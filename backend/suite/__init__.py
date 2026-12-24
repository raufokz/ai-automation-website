"""Workspace suite — nine self-hosted business apps inside the client platform.

Each app is a native re-implementation of the core workflow of a popular
open-source project (no code is copied from those projects):

  inbox       — omnichannel support inbox + live-chat widget  (like Chatwoot)
  scheduling  — booking pages, availability, event types      (like Cal.diy)
  projects    — work packages, board, Gantt, time tracking     (like OpenProject)
  docs        — nested pages, block editor, databases, sharing (like AppFlowy)
  images      — AI image generation through ComfyUI / OpenAI   (like ComfyUI)
  voice       — text-to-speech + voice cloning                 (like VoiceStudio)
  dictation   — speech-to-text dictation + AI cleanup          (like OpenWhispr)
  seo         — site audit crawler, keywords, rank tracking    (like Open-SEO)
  recorder    — screen recording with instant share links      (like Cap)

Call ``register(app, ctx)`` after ``saas.register``.
"""
from flask import Blueprint, abort, jsonify, redirect, render_template, request, session

import saas

from . import common
from . import inbox, scheduling, pm, docs, images, voice, seo, recorder

MODULES = [inbox, scheduling, pm, docs, images, voice, seo, recorder]

TOOLS = [
    {"key": "inbox", "name": "Inbox", "icon": "i-chat", "like": "Chatwoot",
     "desc": "Shared support inbox with a website live-chat widget, assignments, labels, "
             "canned replies and reports."},
    {"key": "scheduling", "name": "Scheduling", "icon": "i-clock", "like": "Cal.diy",
     "desc": "Public booking pages with event types, weekly availability, date overrides, "
             "buffers, confirmations and calendar invites."},
    {"key": "projects", "name": "Projects", "icon": "i-flow", "like": "OpenProject",
     "desc": "Work packages with hierarchy, list, Kanban board, Gantt timeline, comments "
             "and time tracking."},
    {"key": "docs", "name": "Docs & wiki", "icon": "i-doc", "like": "AppFlowy",
     "desc": "Nested pages with a block editor, slash commands, databases with board view, "
             "AI writing and public sharing."},
    {"key": "images", "name": "AI Images", "icon": "i-spark", "like": "ComfyUI",
     "desc": "Generate images through your ComfyUI server (custom node workflows) or an "
             "OpenAI-compatible image API."},
    {"key": "voice", "name": "Voice Studio", "icon": "i-voice", "like": "VoiceStudio",
     "desc": "Text-to-speech with voice library and instant voice cloning via VoiceStudio, "
             "ElevenLabs or OpenAI."},
    {"key": "dictation", "name": "Dictation", "icon": "i-voice", "like": "OpenWhispr",
     "desc": "Dictate with live browser recognition or Whisper, keep a history, custom "
             "vocabulary and AI clean-up."},
    {"key": "seo", "name": "SEO", "icon": "i-layers", "like": "Open-SEO",
     "desc": "Crawl and audit sites, analyse single pages, research keywords and track "
             "rankings and backlinks."},
    {"key": "recorder", "name": "Screen Recorder", "icon": "i-bolt", "like": "Cap",
     "desc": "Record screen, camera and mic in the browser with instant share links, "
             "comments and AI transcripts."},
]
TOOL_KEYS = {t["key"] for t in TOOLS}

bp = Blueprint("suite", __name__)

SUITE_INTEGRATIONS = {
    "comfyui": {"name": "ComfyUI server (AI Images)", "category": "ai",
                "fields": ["url", "api_key"], "secrets": ["api_key"]},
    "voicestudio": {"name": "VoiceStudio / ElevenLabs-compatible TTS", "category": "ai",
                    "fields": ["base_url", "api_key", "model_id"], "secrets": ["api_key"]},
    "speech_to_text": {"name": "Speech-to-text (OpenAI-compatible Whisper)", "category": "ai",
                       "fields": ["base_url", "api_key", "model"], "secrets": ["api_key"]},
    "dataforseo": {"name": "DataForSEO (keywords, SERP, backlinks)", "category": "seo",
                   "fields": ["login", "password"], "secrets": ["password"]},
}


def _test_comfy():
    cfg = common.comfy_cfg()
    if not cfg["url"]:
        return False, "No ComfyUI URL configured (for example http://127.0.0.1:8188)."
    data, error = images.comfy_get("/system_stats")
    if error:
        return False, error
    devices = ", ".join(d.get("name", "?") for d in (data or {}).get("devices", [])[:2])
    return True, f"ComfyUI responded. Devices: {devices or 'unknown'}"


def _test_tts():
    cfg = common.tts_cfg()
    if not cfg["base_url"]:
        return False, ("No base URL configured. VoiceStudio: http://127.0.0.1:3900/elevenlabs "
                       "· ElevenLabs: https://api.elevenlabs.io")
    voices, error = voice.provider_voices()
    if error:
        return False, error
    return True, f"Voices endpoint responded with {len(voices)} voice(s)."


def _test_stt():
    cfg = common.stt_cfg()
    if not cfg["base_url"]:
        return False, "No speech-to-text base URL and no OpenAI key configured."
    status, _h, _raw, error = common.http_call(
        cfg["base_url"] + "/models", headers={"Authorization": "Bearer " + cfg["api_key"]}
        if cfg["api_key"] else {}, timeout=15)
    if status and status < 500 and status != 401 and status != 403:
        return True, f"Server reachable (HTTP {status}) — using model '{cfg['model']}'."
    return False, error or f"HTTP {status}"


def _test_dfs():
    data, error = seo.dfs_call("/v3/appendix/user_data", method="GET")
    if error:
        return False, error
    try:
        money = data["tasks"][0]["result"][0]["money"]["balance"]
        return True, f"DataForSEO responded. Balance: ${money}"
    except Exception:
        return True, "DataForSEO responded."


@bp.before_request
def _guard():
    return saas.csrf_origin_guard()


def _page(template, **extra):
    context = saas._ctx["site_content"]() if "site_content" in saas._ctx else {}
    context.update(extra)
    return render_template(template, **context)


@bp.get("/apps")
@bp.get("/apps/")
def hub_page():
    if not session.get("user_id"):
        return redirect("/login?next=/apps")
    return _page("apps/hub.html", tools=TOOLS, active="hub")


@bp.get("/apps/<tool>")
def tool_page(tool):
    if tool not in TOOL_KEYS:
        abort(404)
    if not session.get("user_id"):
        return redirect(f"/login?next=/apps/{tool}")
    meta = next(t for t in TOOLS if t["key"] == tool)
    return _page(f"apps/{tool}.html", tools=TOOLS, active=tool, tool=meta)


@bp.get("/api/apps/summary")
@common.member_required()
def summary():
    user, org, role = common.ctx()
    stats = {}
    for module in MODULES:
        try:
            stats.update(module.summary(org["id"], user["id"]))
        except Exception as exc:  # keep the hub usable if one app fails
            stats[module.__name__.split(".")[-1]] = {"error": str(exc)[:200]}
    providers = {
        "ai": bool(common.ai_config()["api_key"]),
        "comfyui": bool(common.comfy_cfg()["url"]),
        "tts": bool(common.tts_cfg()["base_url"]),
        "stt": bool(common.stt_cfg()["base_url"]),
        "dataforseo": bool(common.dataforseo_cfg()["login"]),
        "smtp": bool(__import__("os").environ.get("SMTP_HOST")),
    }
    return jsonify({"user": {"id": user["id"], "name": user["name"], "email": user["email"],
                             "role": role},
                    "org": {"id": org["id"], "name": org["name"], "plan": org["plan"],
                            "credits_balance": org["credits_balance"]},
                    "tools": TOOLS, "stats": stats, "providers": providers})


@bp.get("/api/apps/me")
@common.member_required()
def me():
    user, org, role = common.ctx()
    return jsonify({"user": {"id": user["id"], "name": user["name"], "email": user["email"],
                             "role": role},
                    "org": {"id": org["id"], "name": org["name"], "plan": org["plan"],
                            "credits_balance": org["credits_balance"]},
                    "members": common.org_members(org["id"])})


def register(app, ctx):
    conn = ctx["db"]()
    try:
        for module in MODULES:
            conn.executescript(module.SCHEMA)
        conn.commit()
    finally:
        conn.close()
    saas._ctx["site_content"] = ctx.get("site_content")
    app.register_blueprint(bp)
    for module in MODULES:
        app.register_blueprint(module.bp)
        if hasattr(module, "on_boot"):
            module.on_boot()
    saas.INTEGRATIONS.update(SUITE_INTEGRATIONS)
    saas.EXTRA_INTEGRATION_TESTS.update({
        "comfyui": _test_comfy, "voicestudio": _test_tts,
        "speech_to_text": _test_stt, "dataforseo": _test_dfs,
    })
    saas.EXTRA_ENV_MAP.update({
        "comfyui": ["COMFYUI_URL"], "voicestudio": ["VOICESTUDIO_URL", "VOICESTUDIO_API_KEY"],
        "speech_to_text": ["STT_BASE_URL", "STT_API_KEY"],
        "dataforseo": ["DATAFORSEO_LOGIN", "DATAFORSEO_PASSWORD"],
    })
    for key, meta in SUITE_INTEGRATIONS.items():
        common.x("INSERT OR IGNORE INTO integrations (key,name,category,status,updated_at) "
                 "VALUES (?,?,?,'not_configured',?)",
                 (key, meta["name"], meta["category"], common.now_iso()))
