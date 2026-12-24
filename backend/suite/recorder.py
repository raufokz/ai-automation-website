"""Screen Recorder — browser recordings with instant share links (Cap-style).

The browser records with MediaRecorder and uploads small chunks *while it is
still recording* (Cap's "instant mode"), so the share link works seconds
after the user presses stop. Share pages stream with HTTP range support and
carry timestamped comments and emoji reactions.
"""
import os
import re

from flask import (Blueprint, abort, jsonify, redirect, render_template, request, send_file,
                   session)

import saas

from . import common as c

bp = Blueprint("suite_recorder", __name__)
bp.before_request(c.guard)

SCHEMA = """
CREATE TABLE IF NOT EXISTS rec_videos (
    id INTEGER PRIMARY KEY, org_id INTEGER, user_id INTEGER, title TEXT,
    share_token TEXT UNIQUE, visibility TEXT DEFAULT 'public', stored TEXT, mime TEXT,
    size INTEGER DEFAULT 0, duration_sec REAL DEFAULT 0, width INTEGER, height INTEGER,
    status TEXT DEFAULT 'recording', next_seq INTEGER DEFAULT 0, views INTEGER DEFAULT 0,
    transcript TEXT DEFAULT '', summary TEXT DEFAULT '', thumb_stored TEXT,
    created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS rec_comments (
    id INTEGER PRIMARY KEY, video_id INTEGER, org_id INTEGER, user_id INTEGER,
    author_name TEXT, body TEXT DEFAULT '', emoji TEXT DEFAULT '', timestamp_sec REAL,
    created_at TEXT);
CREATE INDEX IF NOT EXISTS idx_rec_videos_org ON rec_videos(org_id, id);
CREATE INDEX IF NOT EXISTS idx_rec_comments_video ON rec_comments(video_id, id);
"""

MAX_BYTES = 2 * 1024 * 1024 * 1024
VIDEO_EXT = {".webm", ".mp4", ".mov", ".m4v", ".mkv"}
EMOJIS = {"👍", "❤️", "😂", "🎉", "😮", "🔥", "👏", "🤔"}


def summary(org_id, user_id):
    row = c.one("SELECT COUNT(*) AS n, COALESCE(SUM(views),0) AS views FROM rec_videos WHERE "
                "org_id=? AND status='ready'", (org_id,))
    return {"recorder": {"videos": row["n"], "views": row["views"]}}


def on_boot():
    c.x("UPDATE rec_videos SET status='ready' WHERE status='recording' AND size>0 AND "
        "updated_at < datetime('now','-1 hour')")


def _video(vid, org_id):
    return c.one("SELECT * FROM rec_videos WHERE id=? AND org_id=?", (vid, org_id))


def _public(row):
    out = {k: row[k] for k in ("id", "title", "share_token", "visibility", "mime", "size",
                               "duration_sec", "width", "height", "status", "views",
                               "transcript", "summary", "created_at", "updated_at", "user_id")}
    out["has_thumb"] = bool(row["thumb_stored"])
    out["share_url"] = f"/r/{row['share_token']}"
    return out


# ═══════════════════════════ library API ═══════════════════════════
@bp.get("/api/apps/recorder/videos")
@c.member_required()
def list_videos():
    _, org, _ = c.ctx()
    rows = c.q("SELECT v.*, u.name AS owner_name, (SELECT COUNT(*) FROM rec_comments r WHERE "
               "r.video_id=v.id) AS comments FROM rec_videos v LEFT JOIN users u ON "
               "u.id=v.user_id WHERE v.org_id=? ORDER BY v.id DESC LIMIT 300", (org["id"],))
    out = []
    for r in rows:
        item = _public(r)
        item["owner_name"] = r["owner_name"]
        item["comments"] = r["comments"]
        out.append(item)
    return jsonify({"videos": out, "stt": bool(c.stt_cfg()["base_url"]),
                    "ai": bool(c.ai_config()["api_key"])})


@bp.post("/api/apps/recorder/videos")
@c.member_required(write=True)
def create_video():
    user, org, _ = c.ctx()
    data = c.body()
    mime = c.s(data.get("mime"), 80).split(";")[0] or "video/webm"
    if mime not in ("video/webm", "video/mp4", "video/x-matroska"):
        return c.err("Unsupported recording format.")
    ext = {"video/mp4": ".mp4", "video/x-matroska": ".mkv"}.get(mime, ".webm")
    stored = c.new_stored_path("recordings", org["id"], ext)
    open(c.upload_path(stored), "wb").close()
    title = c.s(data.get("title"), 160) or f"Recording {c.utcnow().strftime('%d %b %Y %H:%M')}"
    vid = c.x("INSERT INTO rec_videos (org_id,user_id,title,share_token,visibility,stored,mime,"
              "status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,'recording',?,?)",
              (org["id"], user["id"], title, c.token(10), "public", stored, mime, c.now_iso(),
               c.now_iso()))
    row = _video(vid, org["id"])
    return jsonify({"ok": True, "video": _public(row)}), 201


@bp.post("/api/apps/recorder/videos/<int:vid>/chunk")
@c.member_required(write=True)
def upload_chunk(vid):
    c.allow_upload_size(16)
    user, org, _ = c.ctx()
    row = _video(vid, org["id"])
    if not row or row["user_id"] != user["id"]:
        abort(404)
    if row["status"] != "recording":
        return c.err("This recording is already finalised.", 409)
    seq = c.as_int(request.args.get("seq"), -1)
    if seq < row["next_seq"]:
        return jsonify({"ok": True, "duplicate": True, "next_seq": row["next_seq"]})
    if seq != row["next_seq"]:
        return c.err("Chunk out of order.", 409, "out_of_order", next_seq=row["next_seq"])
    data = request.get_data(cache=False)
    if not data:
        return c.err("Empty chunk.")
    if row["size"] + len(data) > MAX_BYTES:
        return c.err("Recording is larger than 2 GB.", 413)
    with open(c.upload_path(row["stored"]), "ab") as fh:
        fh.write(data)
    c.x("UPDATE rec_videos SET size=size+?, next_seq=next_seq+1, updated_at=? WHERE id=?",
        (len(data), c.now_iso(), vid))
    return jsonify({"ok": True, "next_seq": seq + 1})


@bp.post("/api/apps/recorder/videos/<int:vid>/finalize")
@c.member_required(write=True)
def finalize(vid):
    user, org, _ = c.ctx()
    row = _video(vid, org["id"])
    if not row or row["user_id"] != user["id"]:
        abort(404)
    if row["size"] <= 0:
        c.remove_stored(row["stored"])
        c.x("DELETE FROM rec_videos WHERE id=?", (vid,))
        return c.err("Nothing was recorded.", 422)
    data = c.body()
    c.x("UPDATE rec_videos SET status='ready', duration_sec=?, width=?, height=?, updated_at=? "
        "WHERE id=?", (c.as_float(data.get("duration"), 0, 0, 60 * 60 * 10),
                       c.as_int(data.get("width"), 0, 0, 10000),
                       c.as_int(data.get("height"), 0, 0, 10000), c.now_iso(), vid))
    c.audit("user", user["id"], "recorder.create", "rec_video", vid)
    return jsonify({"ok": True, "video": _public(_video(vid, org["id"]))})


@bp.post("/api/apps/recorder/videos/<int:vid>/thumbnail")
@c.member_required(write=True)
def thumbnail(vid):
    c.allow_upload_size(4)
    _, org, _ = c.ctx()
    row = _video(vid, org["id"])
    if not row:
        abort(404)
    data = request.get_data(cache=False)
    if not data or not (data.startswith(b"\x89PNG") or data.startswith(b"\xff\xd8")):
        return c.err("Thumbnail must be PNG or JPEG.")
    if row["thumb_stored"]:
        c.remove_stored(row["thumb_stored"])
    stored = c.store_bytes(data, "recordings", org["id"],
                           ".png" if data.startswith(b"\x89PNG") else ".jpg")
    c.x("UPDATE rec_videos SET thumb_stored=? WHERE id=?", (stored, vid))
    return jsonify({"ok": True})


@bp.post("/api/apps/recorder/upload")
@c.member_required(write=True)
def upload_video():
    c.allow_upload_size(510)
    user, org, _ = c.ctx()
    saved, problem = c.save_file(request.files.get("file"), "recordings", org["id"], VIDEO_EXT, 500)
    if problem:
        return c.err(problem)
    mime = {".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/quicktime",
            ".mkv": "video/x-matroska"}.get(saved["ext"], "video/webm")
    title = c.s(request.form.get("title"), 160) or os.path.splitext(saved["original"])[0][:160]
    vid = c.x("INSERT INTO rec_videos (org_id,user_id,title,share_token,visibility,stored,mime,"
              "size,duration_sec,status,created_at,updated_at) VALUES "
              "(?,?,?,?,?,?,?,?,?,'ready',?,?)",
              (org["id"], user["id"], title, c.token(10), "public", saved["stored"], mime,
               saved["size"], c.as_float(request.form.get("duration"), 0, 0, 36000),
               c.now_iso(), c.now_iso()))
    return jsonify({"ok": True, "video": _public(_video(vid, org["id"]))}), 201


@bp.get("/api/apps/recorder/videos/<int:vid>")
@c.member_required()
def get_video(vid):
    _, org, _ = c.ctx()
    row = _video(vid, org["id"])
    if not row:
        abort(404)
    comments = c.q("SELECT * FROM rec_comments WHERE video_id=? ORDER BY timestamp_sec, id",
                   (vid,))
    return jsonify({"video": _public(row), "comments": comments})


@bp.patch("/api/apps/recorder/videos/<int:vid>")
@c.member_required(write=True)
def update_video(vid):
    user, org, role = c.ctx()
    row = _video(vid, org["id"])
    if not row:
        abort(404)
    if row["user_id"] != user["id"] and role not in c.MANAGE_ROLES:
        return c.err("Only the owner can edit this recording.", 403)
    data = c.body()
    title = c.s(data.get("title"), 160) or row["title"]
    visibility = data.get("visibility") if data.get("visibility") in ("public", "workspace") \
        else row["visibility"]
    c.x("UPDATE rec_videos SET title=?, visibility=?, updated_at=? WHERE id=?",
        (title, visibility, c.now_iso(), vid))
    if data.get("rotate_link"):
        c.x("UPDATE rec_videos SET share_token=? WHERE id=?", (c.token(10), vid))
    return jsonify({"ok": True, "video": _public(_video(vid, org["id"]))})


@bp.delete("/api/apps/recorder/videos/<int:vid>")
@c.member_required(write=True)
def delete_video(vid):
    user, org, role = c.ctx()
    row = _video(vid, org["id"])
    if not row:
        abort(404)
    if row["user_id"] != user["id"] and role not in c.MANAGE_ROLES:
        return c.err("Only the owner can delete this recording.", 403)
    c.remove_stored(row["stored"])
    if row["thumb_stored"]:
        c.remove_stored(row["thumb_stored"])
    c.x("DELETE FROM rec_comments WHERE video_id=?", (vid,))
    c.x("DELETE FROM rec_videos WHERE id=?", (vid,))
    return jsonify({"ok": True})


@bp.post("/api/apps/recorder/videos/<int:vid>/ai")
@c.member_required(write=True)
def ai_transcript(vid):
    from . import voice
    _, org, _ = c.ctx()
    row = _video(vid, org["id"])
    if not row or row["status"] != "ready":
        abort(404)
    transcript = row["transcript"]
    if not transcript:
        if row["size"] > 25 * 1024 * 1024:
            return c.err("Transcription supports recordings up to 25 MB (about 10-20 minutes).",
                         413)
        blocked = c.ensure_credits(org["id"], 1)
        if blocked:
            return blocked
        with open(c.upload_path(row["stored"]), "rb") as fh:
            audio = fh.read()
        ext = os.path.splitext(row["stored"])[1] or ".webm"
        transcript, error = voice.transcribe_bytes(org["id"], audio, "recording" + ext,
                                                   row["mime"] or "video/webm")
        if error:
            return error
        minutes = max(1, int(((row["duration_sec"] or 60) + 59) // 60))
        c.charge(org["id"], minutes, "recorder.transcribe", f"video:{vid}")
        c.x("UPDATE rec_videos SET transcript=? WHERE id=?", (transcript or "(no speech)", vid))
    summary_text = row["summary"]
    if transcript and c.ai_config()["api_key"] and not summary_text:
        text, error = c.ai_complete(
            org["id"], "Write a short title (max 8 words) on the first line, then a 2-3 sentence "
                       "summary of this screen recording transcript, then up to 5 chapter "
                       "bullets starting with '- '.", transcript[:12000], "recorder.summary",
            0.3, 600)
        if text:
            summary_text = text
            first = text.splitlines()[0].strip().strip("#*\"' ")[:160]
            if first and row["title"].startswith("Recording "):
                c.x("UPDATE rec_videos SET title=? WHERE id=?", (first, vid))
            c.x("UPDATE rec_videos SET summary=? WHERE id=?", (summary_text, vid))
    return jsonify({"ok": True, "transcript": transcript, "summary": summary_text})


@bp.delete("/api/apps/recorder/comments/<int:cid>")
@c.member_required(write=True)
def delete_comment(cid):
    _, org, _ = c.ctx()
    c.x("DELETE FROM rec_comments WHERE id=? AND org_id=?", (cid, org["id"]))
    return jsonify({"ok": True})


# ═══════════════════════════ public share ═══════════════════════════
def _shared(tok):
    row = c.one("SELECT * FROM rec_videos WHERE share_token=? AND status IN ('ready','recording')",
                (tok,))
    if not row:
        return None, 404
    if row["visibility"] == "workspace":
        uid = session.get("user_id")
        if not uid or not c.is_member(row["org_id"], uid):
            return row, 403
    return row, 200


@bp.get("/r/<tok>")
def share_page(tok):
    row, code = _shared(tok)
    if code == 404:
        abort(404)
    if code == 403:
        return redirect(f"/login?next=/r/{tok}")
    seen = session.get("rec_seen", [])
    if row["id"] not in seen and session.get("user_id") != row["user_id"]:
        c.x("UPDATE rec_videos SET views=views+1 WHERE id=?", (row["id"],))
        session["rec_seen"] = (seen + [row["id"]])[-200:]
        row["views"] += 1
    owner = c.one("SELECT name FROM users WHERE id=?", (row["user_id"],))
    org = c.one("SELECT name FROM orgs WHERE id=?", (row["org_id"],))
    is_member = bool(session.get("user_id")) and c.is_member(row["org_id"], session["user_id"])
    fn = saas._ctx.get("site_content")
    context = fn() if fn else {}
    return render_template("apps/recording_share.html", video=_public(row),
                           owner_name=owner["name"] if owner else "", org_name=org["name"] if org
                           else "", is_member=is_member, emojis=sorted(EMOJIS), **context)


@bp.get("/r/<tok>/video")
def share_video(tok):
    row, code = _shared(tok)
    if code != 200:
        abort(code)
    path = c.upload_path(row["stored"])
    if not os.path.isfile(path):
        abort(404)
    ext = os.path.splitext(path)[1]
    name = re.sub(r"[^A-Za-z0-9 _-]", "", row["title"])[:60].strip() or "recording"
    return send_file(path, mimetype=row["mime"] or "video/webm", conditional=True,
                     as_attachment=request.args.get("download") == "1",
                     download_name=f"{name}{ext}", max_age=0)


@bp.get("/r/<tok>/thumb")
def share_thumb(tok):
    row, code = _shared(tok)
    if code != 200 or not row["thumb_stored"]:
        abort(404)
    path = c.upload_path(row["thumb_stored"])
    if not os.path.isfile(path):
        abort(404)
    return send_file(path, max_age=3600)


@bp.get("/api/r/<tok>/comments")
def share_comments(tok):
    row, code = _shared(tok)
    if code != 200:
        return c.err("Not available.", code)
    rows = c.q("SELECT id,author_name,body,emoji,timestamp_sec,created_at FROM rec_comments "
               "WHERE video_id=? ORDER BY timestamp_sec, id", (row["id"],))
    return jsonify({"comments": rows})


@bp.post("/api/r/<tok>/comments")
def share_comment(tok):
    row, code = _shared(tok)
    if code != 200:
        return c.err("Not available.", code)
    if c.rate_limited("rec-comment", 30, 600):
        return c.err("You are commenting too quickly.", 429)
    data = c.body()
    emoji = data.get("emoji") if data.get("emoji") in EMOJIS else ""
    text = c.s(data.get("body"), 2000)
    if not text and not emoji:
        return c.err("Write a comment or pick a reaction.")
    uid = session.get("user_id")
    user = c.one("SELECT id,name,email FROM users WHERE id=?", (uid,)) if uid else None
    name = (user["name"] or user["email"].split("@")[0]) if user else \
        (c.s(data.get("name"), 60) or "Guest")
    cid = c.x("INSERT INTO rec_comments (video_id,org_id,user_id,author_name,body,emoji,"
              "timestamp_sec,created_at) VALUES (?,?,?,?,?,?,?,?)",
              (row["id"], row["org_id"], user["id"] if user else None, name, text, emoji,
               c.as_float(data.get("timestamp"), 0, 0, 36000), c.now_iso()))
    if (not user or user["id"] != row["user_id"]) and text:
        c.notify(row["user_id"], row["org_id"], "recorder", f"{name} commented on your video",
                 text[:180], f"/r/{tok}")
    return jsonify({"ok": True, "id": cid}), 201
