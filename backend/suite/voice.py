"""Voice Studio (text-to-speech, voice cloning) and Dictation (speech-to-text).

Text-to-speech speaks the ElevenLabs-compatible API, which VoiceStudio serves
locally at http://127.0.0.1:3900/elevenlabs (and ElevenLabs serves in the
cloud). OpenAI ``/audio/speech`` is a second provider. Dictation uses any
OpenAI-compatible ``/audio/transcriptions`` endpoint (OpenAI Whisper,
VoiceStudio's local server, faster-whisper servers) plus the browser's own
live speech recognition, which needs no server at all.
"""
import json
import os
import re

from flask import Blueprint, abort, jsonify, request, send_file

from . import common as c

bp = Blueprint("suite_voice", __name__)
bp.before_request(c.guard)

SCHEMA = """
CREATE TABLE IF NOT EXISTS voice_generations (
    id INTEGER PRIMARY KEY, org_id INTEGER, user_id INTEGER, provider TEXT, voice_id TEXT,
    voice_name TEXT, model TEXT, text TEXT, settings TEXT DEFAULT '{}', stored TEXT,
    mime TEXT, chars INTEGER, created_at TEXT);
CREATE TABLE IF NOT EXISTS voice_clones (
    id INTEGER PRIMARY KEY, org_id INTEGER, user_id INTEGER, name TEXT, language TEXT,
    provider_voice_id TEXT, sample_stored TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS dict_transcripts (
    id INTEGER PRIMARY KEY, org_id INTEGER, user_id INTEGER, source TEXT, provider TEXT,
    language TEXT DEFAULT '', text TEXT DEFAULT '', cleaned_text TEXT DEFAULT '',
    cleanup_mode TEXT DEFAULT '', duration_sec REAL DEFAULT 0, audio_stored TEXT,
    audio_mime TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS dict_dictionary (
    id INTEGER PRIMARY KEY, org_id INTEGER, user_id INTEGER, word TEXT, created_at TEXT);
CREATE INDEX IF NOT EXISTS idx_dict_tr_user ON dict_transcripts(user_id, id);
"""

OPENAI_VOICES = ["alloy", "ash", "ballad", "coral", "echo", "fable", "nova", "onyx", "sage",
                 "shimmer", "verse"]
AUDIO_EXT = {".webm", ".mp3", ".wav", ".m4a", ".ogg", ".oga", ".mp4", ".mpeg", ".mpga", ".flac"}
MAX_TTS_CHARS = 5000


def summary(org_id, user_id):
    gens = c.one("SELECT COUNT(*) AS n, COALESCE(SUM(chars),0) AS chars FROM voice_generations "
                 "WHERE org_id=?", (org_id,))
    tr = c.one("SELECT COUNT(*) AS n, COALESCE(SUM(duration_sec),0) AS secs FROM "
               "dict_transcripts WHERE user_id=?", (user_id,))
    return {"voice": {"generations": gens["n"], "chars": gens["chars"]},
            "dictation": {"transcripts": tr["n"], "minutes": round((tr["secs"] or 0) / 60, 1)}}


# ── provider helpers ────────────────────────────────────────────────────────
def _tts_headers(json_body=True):
    cfg = c.tts_cfg()
    headers = {"Accept": "application/json"}
    if json_body:
        headers["Content-Type"] = "application/json"
    if cfg["api_key"]:
        headers["xi-api-key"] = cfg["api_key"]
    return headers


def provider_voices():
    cfg = c.tts_cfg()
    if not cfg["base_url"]:
        return [], "VoiceStudio / ElevenLabs is not configured."
    data, error = c.http_json(cfg["base_url"] + "/v1/voices", headers=_tts_headers(False),
                              timeout=20)
    if error:
        return [], error
    voices = []
    for v in (data or {}).get("voices", [])[:500]:
        voices.append({"voice_id": v.get("voice_id"), "name": v.get("name") or v.get("voice_id"),
                       "category": v.get("category", ""),
                       "labels": v.get("labels") or {},
                       "preview_url": v.get("preview_url") if str(
                           v.get("preview_url") or "").startswith("https://") else ""})
    return voices, ""


def _charge_chars(org_id, chars, kind):
    return c.charge(org_id, max(1, (chars + 499) // 500), kind, f"chars:{chars}")


# ═══════════════════════════ Voice Studio ═══════════════════════════
@bp.get("/api/apps/voice/state")
@c.member_required()
def voice_state():
    _, org, _ = c.ctx()
    tts = bool(c.tts_cfg()["base_url"])
    voices, error = provider_voices() if tts else ([], "")
    clones = c.q("SELECT id,name,language,provider_voice_id,created_at FROM voice_clones WHERE "
                 "org_id=? ORDER BY id DESC", (org["id"],))
    return jsonify({"providers": {"voicestudio": tts, "openai": bool(c.ai_config()["api_key"])},
                    "provider_url": c.tts_cfg()["base_url"], "voices": voices,
                    "voices_error": error, "openai_voices": OPENAI_VOICES, "clones": clones,
                    "credits": c.credits_available(org["id"]), "max_chars": MAX_TTS_CHARS})


@bp.post("/api/apps/voice/generate")
@c.member_required(write=True)
def voice_generate():
    user, org, _ = c.ctx()
    data = c.body()
    provider = data.get("provider") if data.get("provider") in ("voicestudio", "openai") \
        else "voicestudio"
    text = c.s(data.get("text"), MAX_TTS_CHARS)
    if not text:
        return c.err("Type something to speak.")
    blocked = c.ensure_credits(org["id"], max(1, len(text) // 500))
    if blocked:
        return blocked
    settings = {"stability": c.as_float(data.get("stability"), 0.5, 0, 1),
                "similarity_boost": c.as_float(data.get("similarity"), 0.75, 0, 1),
                "style": c.as_float(data.get("style"), 0, 0, 1),
                "speed": c.as_float(data.get("speed"), 1.0, 0.7, 1.2 if provider != "openai" else 4)}
    if provider == "voicestudio":
        cfg = c.tts_cfg()
        if not cfg["base_url"]:
            return c.setup_required(["VoiceStudio / ElevenLabs base URL (Admin → Integrations)"],
                                    "Text-to-speech server is not configured.")
        voice_id = re.sub(r"[^A-Za-z0-9_.:-]", "", c.s(data.get("voice_id"), 100)) or "default"
        model = c.s(data.get("model"), 80) or cfg["model"] or "eleven_multilingual_v2"
        payload = {"text": text, "model_id": model,
                   "voice_settings": {k: settings[k] for k in
                                      ("stability", "similarity_boost", "style", "speed")}}
        headers = _tts_headers()
        headers["Accept"] = "audio/mpeg"
        status, resp_headers, raw, error = c.http_call(
            f"{cfg['base_url']}/v1/text-to-speech/{voice_id}?output_format=mp3_44100_128",
            "POST", headers, json.dumps(payload).encode(), timeout=240)
    else:
        ai = c.ai_config(org["id"])
        if not ai["api_key"]:
            return c.setup_required(["LLM_API_KEY (Admin → Integrations → OpenAI)"],
                                    "OpenAI text-to-speech is not configured.")
        voice_id = data.get("voice_id") if data.get("voice_id") in OPENAI_VOICES else "alloy"
        model = c.s(data.get("model"), 60) or "gpt-4o-mini-tts"
        payload = {"model": model, "voice": voice_id, "input": text, "response_format": "mp3",
                   "speed": settings["speed"]}
        instructions = c.s(data.get("instructions"), 500)
        if instructions and "tts-1" not in model:
            payload["instructions"] = instructions
        status, resp_headers, raw, error = c.http_call(
            ai["base_url"] + "/audio/speech", "POST",
            {"Content-Type": "application/json", "Authorization": "Bearer " + ai["api_key"]},
            json.dumps(payload).encode(), timeout=180)
    if error or not raw:
        return c.err("Text-to-speech failed: " + (error or "empty audio"), 502, "provider_error")
    mime = (resp_headers.get("Content-Type") or resp_headers.get("content-type") or
            "audio/mpeg").split(";")[0]
    if "json" in mime or "text" in mime:
        return c.err("Provider returned an error: " + raw[:300].decode("utf-8", "replace"), 502)
    ext = {"audio/wav": ".wav", "audio/x-wav": ".wav", "audio/ogg": ".ogg",
           "audio/opus": ".ogg", "audio/flac": ".flac"}.get(mime, ".mp3")
    stored = c.store_bytes(raw, "voice", org["id"], ext)
    _charge_chars(org["id"], len(text), f"voice.{provider}")
    gid = c.x("INSERT INTO voice_generations (org_id,user_id,provider,voice_id,voice_name,model,"
              "text,settings,stored,mime,chars,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
              (org["id"], user["id"], provider, voice_id,
               c.s(data.get("voice_name"), 100) or voice_id, model, text, json.dumps(settings),
               stored, mime, len(text), c.now_iso()))
    return jsonify({"ok": True, "id": gid, "audio_url": f"/api/apps/voice/generations/{gid}/audio"}), 201


@bp.get("/api/apps/voice/generations")
@c.member_required()
def voice_history():
    _, org, _ = c.ctx()
    rows = c.q("SELECT g.id,g.provider,g.voice_id,g.voice_name,g.model,g.text,g.chars,"
               "g.created_at,u.name AS user_name FROM voice_generations g LEFT JOIN users u ON "
               "u.id=g.user_id WHERE g.org_id=? ORDER BY g.id DESC LIMIT 200", (org["id"],))
    return jsonify({"generations": rows})


@bp.get("/api/apps/voice/generations/<int:gid>/audio")
@c.member_required()
def voice_audio(gid):
    _, org, _ = c.ctx()
    row = c.one("SELECT * FROM voice_generations WHERE id=? AND org_id=?", (gid, org["id"]))
    if not row or not os.path.isfile(c.upload_path(row["stored"])):
        abort(404)
    name = re.sub(r"[^A-Za-z0-9]+", "-", row["text"][:32]).strip("-") or "speech"
    ext = os.path.splitext(row["stored"])[1]
    return send_file(c.upload_path(row["stored"]), mimetype=row["mime"] or "audio/mpeg",
                     as_attachment=request.args.get("download") == "1",
                     download_name=f"{name}-{gid}{ext}")


@bp.delete("/api/apps/voice/generations/<int:gid>")
@c.member_required(write=True)
def voice_delete(gid):
    _, org, _ = c.ctx()
    row = c.one("SELECT * FROM voice_generations WHERE id=? AND org_id=?", (gid, org["id"]))
    if not row:
        abort(404)
    c.remove_stored(row["stored"])
    c.x("DELETE FROM voice_generations WHERE id=?", (gid,))
    return jsonify({"ok": True})


@bp.post("/api/apps/voice/clones")
@c.member_required(write=True)
def voice_clone():
    c.allow_upload_size(25)
    user, org, _ = c.ctx()
    cfg = c.tts_cfg()
    if not cfg["base_url"]:
        return c.setup_required(["VoiceStudio / ElevenLabs base URL (Admin → Integrations)"],
                                "Voice cloning needs VoiceStudio or ElevenLabs.")
    name = c.s(request.form.get("name"), 80)
    if not name:
        return c.err("Name the voice.")
    if request.form.get("consent") != "1":
        return c.err("Confirm you have the speaker's permission to clone this voice.")
    saved, problem = c.save_file(request.files.get("file"), "voice", org["id"], AUDIO_EXT, 20)
    if problem:
        return c.err(problem)
    with open(c.upload_path(saved["stored"]), "rb") as fh:
        audio = fh.read()
    language = c.s(request.form.get("language"), 10)
    fields = [("name", name), ("description", c.s(request.form.get("description"), 300))]
    if language:
        fields.append(("labels", json.dumps({"language": language})))
    body, ctype = c.multipart(fields, [("files", saved["original"], saved["mime"], audio)])
    headers = _tts_headers(False)
    headers["Content-Type"] = ctype
    status, _h, raw, error = c.http_call(cfg["base_url"] + "/v1/voices/add", "POST", headers,
                                         body, timeout=300)
    if error:
        c.remove_stored(saved["stored"])
        return c.err("Voice cloning failed: " + error, 502, "provider_error")
    try:
        voice_id = json.loads(raw.decode()).get("voice_id")
    except Exception:
        voice_id = None
    if not voice_id:
        c.remove_stored(saved["stored"])
        return c.err("Provider did not return a voice_id.", 502)
    cid = c.x("INSERT INTO voice_clones (org_id,user_id,name,language,provider_voice_id,"
              "sample_stored,created_at) VALUES (?,?,?,?,?,?,?)",
              (org["id"], user["id"], name, language, voice_id, saved["stored"], c.now_iso()))
    c.audit("user", user["id"], "voice.clone", "voice_clone", cid, name)
    return jsonify({"ok": True, "id": cid, "voice_id": voice_id}), 201


@bp.delete("/api/apps/voice/clones/<int:cid>")
@c.member_required(write=True)
def voice_clone_delete(cid):
    _, org, _ = c.ctx()
    row = c.one("SELECT * FROM voice_clones WHERE id=? AND org_id=?", (cid, org["id"]))
    if not row:
        abort(404)
    cfg = c.tts_cfg()
    note = ""
    if cfg["base_url"] and row["provider_voice_id"]:
        _s, _h, _b, error = c.http_call(f"{cfg['base_url']}/v1/voices/{row['provider_voice_id']}",
                                        "DELETE", _tts_headers(False), timeout=30)
        if error:
            note = "Removed here, but the provider reported: " + error[:200]
    c.remove_stored(row["sample_stored"])
    c.x("DELETE FROM voice_clones WHERE id=?", (cid,))
    return jsonify({"ok": True, "note": note})


# ═══════════════════════════ Dictation ═══════════════════════════
def _dictionary(user_id):
    return [r["word"] for r in c.q("SELECT word FROM dict_dictionary WHERE user_id=? ORDER BY "
                                   "word", (user_id,))]


@bp.get("/api/apps/dictation/state")
@c.member_required()
def dictation_state():
    user, org, _ = c.ctx()
    cfg = c.stt_cfg()
    stats = c.one("SELECT COUNT(*) AS n, COALESCE(SUM(duration_sec),0) AS secs, "
                  "COALESCE(SUM(length(text)-length(replace(text,' ',''))+1),0) AS words "
                  "FROM dict_transcripts WHERE user_id=? AND text!=''", (user["id"],))
    return jsonify({"stt": {"configured": bool(cfg["base_url"]), "model": cfg["model"],
                            "source": cfg["source"]},
                    "ai": bool(c.ai_config()["api_key"]),
                    "dictionary": c.q("SELECT id, word FROM dict_dictionary WHERE user_id=? "
                                      "ORDER BY word", (user["id"],)),
                    "stats": {"transcripts": stats["n"], "minutes": round(stats["secs"] / 60, 1),
                              "words": stats["words"]},
                    "credits": c.credits_available(org["id"])})


def transcribe_bytes(org_id, audio, filename, mime, language="", prompt=""):
    """Returns (text, error_response)."""
    cfg = c.stt_cfg()
    if not cfg["base_url"]:
        return None, c.setup_required(
            ["Speech-to-text base URL or LLM_API_KEY (Admin → Integrations)"],
            "No speech-to-text provider is configured. Use 'Browser live' mode, or connect "
            "OpenAI Whisper / a local Whisper server.")
    fields = [("model", cfg["model"]), ("response_format", "json")]
    if language:
        fields.append(("language", language))
    if prompt:
        fields.append(("prompt", prompt[:800]))
    body, ctype = c.multipart(fields, [("file", filename, mime, audio)])
    headers = {"Content-Type": ctype, "Accept": "application/json"}
    if cfg["api_key"]:
        headers["Authorization"] = "Bearer " + cfg["api_key"]
    status, _h, raw, error = c.http_call(cfg["base_url"] + "/audio/transcriptions", "POST",
                                         headers, body, timeout=300)
    if error:
        return None, c.err("Transcription failed: " + error, 502, "provider_error")
    text = raw.decode("utf-8", "replace")
    try:
        parsed = json.loads(text)
        text = parsed.get("text", "") if isinstance(parsed, dict) else str(parsed)
    except Exception:
        pass
    return text.strip(), None


@bp.post("/api/apps/dictation/transcribe")
@c.member_required(write=True)
def dictation_transcribe():
    c.allow_upload_size(26)
    user, org, _ = c.ctx()
    blocked = c.ensure_credits(org["id"], 1)
    if blocked:
        return blocked
    saved, problem = c.save_file(request.files.get("file"), "dictation", org["id"], AUDIO_EXT, 25)
    if problem:
        return c.err(problem)
    language = re.sub(r"[^a-z-]", "", c.s(request.form.get("language"), 8).lower())
    with open(c.upload_path(saved["stored"]), "rb") as fh:
        audio = fh.read()
    prompt = ", ".join(_dictionary(user["id"]))
    text, error = transcribe_bytes(org["id"], audio, saved["original"] or "audio.webm",
                                   saved["mime"], language, prompt)
    if error:
        c.remove_stored(saved["stored"])
        return error
    duration = c.as_float(request.form.get("duration"), 0, 0, 60 * 60 * 4)
    minutes = max(1, int((duration + 59) // 60)) if duration else max(1, saved["size"] // 1_000_000)
    c.charge(org["id"], minutes, "dictation.transcribe", f"seconds:{int(duration)}")
    keep = request.form.get("keep_audio", "1") == "1"
    if not keep:
        c.remove_stored(saved["stored"])
    tid = c.x("INSERT INTO dict_transcripts (org_id,user_id,source,provider,language,text,"
              "duration_sec,audio_stored,audio_mime,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
              (org["id"], user["id"], c.s(request.form.get("source"), 20) or "upload",
               c.stt_cfg()["source"], language, text, duration,
               saved["stored"] if keep else None, saved["mime"], c.now_iso()))
    return jsonify({"ok": True, "id": tid, "text": text}), 201


@bp.post("/api/apps/dictation/transcripts")
@c.member_required(write=True)
def dictation_save():
    """Save a transcript produced by the browser's live speech recognition."""
    user, org, _ = c.ctx()
    data = c.body()
    text = c.s(data.get("text"), 100000)
    if not text:
        return c.err("Nothing to save.")
    tid = c.x("INSERT INTO dict_transcripts (org_id,user_id,source,provider,language,text,"
              "duration_sec,created_at) VALUES (?,?,?,?,?,?,?,?)",
              (org["id"], user["id"], "browser", "browser",
               re.sub(r"[^A-Za-z-]", "", c.s(data.get("language"), 12)), text,
               c.as_float(data.get("duration"), 0, 0, 60 * 60 * 4), c.now_iso()))
    return jsonify({"ok": True, "id": tid}), 201


@bp.get("/api/apps/dictation/transcripts")
@c.member_required()
def dictation_list():
    user, _, _ = c.ctx()
    sql = ("SELECT id,source,provider,language,text,cleaned_text,cleanup_mode,duration_sec,"
           "audio_stored IS NOT NULL AS has_audio,created_at FROM dict_transcripts WHERE user_id=?")
    args = [user["id"]]
    term = c.s(request.args.get("q"), 100)
    if term:
        sql += " AND (text LIKE ? OR cleaned_text LIKE ?)"
        args += [f"%{term}%", f"%{term}%"]
    sql += " ORDER BY id DESC LIMIT 300"
    return jsonify({"transcripts": c.q(sql, args)})


@bp.patch("/api/apps/dictation/transcripts/<int:tid>")
@c.member_required(write=True)
def dictation_edit(tid):
    user, _, _ = c.ctx()
    if not c.one("SELECT id FROM dict_transcripts WHERE id=? AND user_id=?", (tid, user["id"])):
        abort(404)
    data = c.body()
    if "text" in data:
        c.x("UPDATE dict_transcripts SET text=? WHERE id=?", (c.s(data["text"], 100000), tid))
    if "cleaned_text" in data:
        c.x("UPDATE dict_transcripts SET cleaned_text=? WHERE id=?",
            (c.s(data["cleaned_text"], 100000), tid))
    return jsonify({"ok": True})


@bp.delete("/api/apps/dictation/transcripts/<int:tid>")
@c.member_required(write=True)
def dictation_delete(tid):
    user, _, _ = c.ctx()
    row = c.one("SELECT * FROM dict_transcripts WHERE id=? AND user_id=?", (tid, user["id"]))
    if not row:
        abort(404)
    if row["audio_stored"]:
        c.remove_stored(row["audio_stored"])
    c.x("DELETE FROM dict_transcripts WHERE id=?", (tid,))
    return jsonify({"ok": True})


@bp.get("/api/apps/dictation/transcripts/<int:tid>/audio")
@c.member_required()
def dictation_audio(tid):
    user, _, _ = c.ctx()
    row = c.one("SELECT * FROM dict_transcripts WHERE id=? AND user_id=?", (tid, user["id"]))
    if not row or not row["audio_stored"] or not os.path.isfile(c.upload_path(row["audio_stored"])):
        abort(404)
    return send_file(c.upload_path(row["audio_stored"]), mimetype=row["audio_mime"] or "audio/webm")


CLEANUP = {
    "clean": "Clean up this dictated text: fix punctuation, capitalisation and obvious "
             "speech-recognition errors, remove filler words (um, uh, like) and false starts. "
             "Keep the speaker's wording and language. Return only the cleaned text.",
    "email": "Turn this dictation into a clear, polite email with a greeting and sign-off. "
             "Keep all facts. Return only the email.",
    "notes": "Turn this dictation into well-structured meeting notes with short headings and "
             "bullet points. Return only the notes.",
    "bullets": "Rewrite this dictation as concise bullet points (lines starting with '- '). "
               "Return only the bullets.",
    "formal": "Rewrite this dictation in a formal, professional tone. Return only the text.",
    "translate": "Translate this dictation to English. Return only the translation.",
}


@bp.post("/api/apps/dictation/cleanup")
@c.member_required(write=True)
def dictation_cleanup():
    user, org, _ = c.ctx()
    data = c.body()
    mode = data.get("mode") or "clean"
    text = c.s(data.get("text"), 20000)
    tid = c.as_int(data.get("id"), 0)
    if tid:
        row = c.one("SELECT text FROM dict_transcripts WHERE id=? AND user_id=?",
                    (tid, user["id"]))
        if not row:
            abort(404)
        text = text or row["text"]
    if not text:
        return c.err("There is no text to clean up.")
    if mode == "custom":
        instruction = c.s(data.get("instruction"), 600)
        if not instruction:
            return c.err("Tell the assistant what to do.")
        system = ("You transform dictated text according to the user's instruction. Return only "
                  "the result. Instruction: " + instruction)
    elif mode in CLEANUP:
        system = CLEANUP[mode]
    else:
        return c.err("Unknown clean-up mode.")
    words = _dictionary(user["id"])
    if words:
        system += " Preserve these spellings exactly: " + ", ".join(words[:80]) + "."
    result, error = c.ai_complete(org["id"], system, text, f"dictation.{mode}", 0.2, 2000)
    if error:
        return error
    if tid:
        c.x("UPDATE dict_transcripts SET cleaned_text=?, cleanup_mode=? WHERE id=?",
            (result, mode, tid))
    return jsonify({"ok": True, "text": result})


@bp.post("/api/apps/dictation/dictionary")
@c.member_required(write=True)
def dictionary_add():
    user, org, _ = c.ctx()
    words = [w.strip() for w in re.split(r"[,\n]", c.s(c.body().get("word"), 2000)) if w.strip()]
    if not words:
        return c.err("Enter a word or phrase.")
    existing = set(w.lower() for w in _dictionary(user["id"]))
    added = 0
    for word in words[:50]:
        if word.lower() in existing or len(word) > 60:
            continue
        c.x("INSERT INTO dict_dictionary (org_id,user_id,word,created_at) VALUES (?,?,?,?)",
            (org["id"], user["id"], word, c.now_iso()))
        existing.add(word.lower())
        added += 1
    return jsonify({"ok": True, "added": added}), 201


@bp.delete("/api/apps/dictation/dictionary/<int:wid>")
@c.member_required(write=True)
def dictionary_delete(wid):
    user, _, _ = c.ctx()
    c.x("DELETE FROM dict_dictionary WHERE id=? AND user_id=?", (wid, user["id"]))
    return jsonify({"ok": True})
