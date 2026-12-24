"""Inbox — shared support desk with a website live-chat widget (Chatwoot-style).

Agents work conversations in /apps/inbox. Visitors chat through an embeddable
widget (``/inbox-widget.js``) that talks to the CORS-enabled public API under
``/api/inbox-public/<channel token>/``. API channels accept inbound messages
from other systems and push agent replies to an optional webhook.
"""
import json
import os
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

from flask import Blueprint, Response, abort, jsonify, request, send_file

import saas

from . import common as c

bp = Blueprint("suite_inbox", __name__)

SCHEMA = """
CREATE TABLE IF NOT EXISTS inbox_channels (
    id INTEGER PRIMARY KEY, org_id INTEGER, name TEXT, kind TEXT DEFAULT 'website',
    token TEXT UNIQUE, settings TEXT DEFAULT '{}', active INTEGER DEFAULT 1, created_at TEXT);
CREATE TABLE IF NOT EXISTS inbox_contacts (
    id INTEGER PRIMARY KEY, org_id INTEGER, name TEXT DEFAULT '', email TEXT DEFAULT '',
    phone TEXT DEFAULT '', company TEXT DEFAULT '', notes TEXT DEFAULT '',
    identifier TEXT DEFAULT '', visitor_token TEXT, attrs TEXT DEFAULT '{}',
    last_seen TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS inbox_conversations (
    id INTEGER PRIMARY KEY, org_id INTEGER, channel_id INTEGER, contact_id INTEGER,
    status TEXT DEFAULT 'open', assignee_id INTEGER, priority TEXT DEFAULT 'none',
    subject TEXT DEFAULT '', labels TEXT DEFAULT '[]', unread_agent INTEGER DEFAULT 0,
    unread_contact INTEGER DEFAULT 0, last_message_at TEXT, first_reply_at TEXT,
    resolved_at TEXT, snoozed_until TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS inbox_messages (
    id INTEGER PRIMARY KEY, org_id INTEGER, conversation_id INTEGER,
    sender_type TEXT, sender_id INTEGER, body TEXT, private INTEGER DEFAULT 0,
    created_at TEXT);
CREATE TABLE IF NOT EXISTS inbox_canned (
    id INTEGER PRIMARY KEY, org_id INTEGER, short_code TEXT, content TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS inbox_labels (
    id INTEGER PRIMARY KEY, org_id INTEGER, title TEXT, color TEXT DEFAULT '#22d3ee');
CREATE INDEX IF NOT EXISTS idx_inbox_conv_org ON inbox_conversations(org_id, status);
CREATE INDEX IF NOT EXISTS idx_inbox_msg_conv ON inbox_messages(conversation_id, id);
CREATE INDEX IF NOT EXISTS idx_inbox_contact_visitor ON inbox_contacts(visitor_token);
"""

STATUSES = ("open", "pending", "resolved", "snoozed")
PRIORITIES = ("none", "low", "medium", "high", "urgent")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


@bp.before_request
def _guard():
    if request.path.startswith("/api/inbox-public/") or request.path == "/inbox-widget.js":
        return None
    return saas.csrf_origin_guard()


def summary(org_id, user_id):
    row = c.one("SELECT SUM(status='open') AS open, SUM(status='pending') AS pending, "
                "SUM(unread_agent>0 AND status!='resolved') AS unread, COUNT(*) AS total "
                "FROM inbox_conversations WHERE org_id=?", (org_id,))
    return {"inbox": {"open": row["open"] or 0, "pending": row["pending"] or 0,
                      "unread": row["unread"] or 0, "total": row["total"] or 0}}


def _settings(channel):
    return c.jload(channel["settings"], {})


def _ensure_default_channel(org_id):
    if not c.one("SELECT id FROM inbox_channels WHERE org_id=?", (org_id,)):
        c.x("INSERT INTO inbox_channels (org_id,name,kind,token,settings,active,created_at) "
            "VALUES (?,?,?,?,?,1,?)",
            (org_id, "Website chat", "website", c.token(18),
             json.dumps({"color": "#22d3ee", "greeting": "Hi there! How can we help?",
                         "away_message": "We typically reply within a few hours.",
                         "require_email": False, "allowed_domains": ""}), c.now_iso()))


def _conv_row(conv_id, org_id):
    return c.one("SELECT * FROM inbox_conversations WHERE id=? AND org_id=?", (conv_id, org_id))


def _serialize_conv(row):
    row = dict(row)
    row["labels"] = c.jload(row.get("labels"), [])
    return row


def _add_message(conv, sender_type, sender_id, text, private=False):
    now = c.now_iso()
    mid = c.x("INSERT INTO inbox_messages (org_id,conversation_id,sender_type,sender_id,body,"
              "private,created_at) VALUES (?,?,?,?,?,?,?)",
              (conv["org_id"], conv["id"], sender_type, sender_id, text, 1 if private else 0, now))
    if sender_type == "contact":
        c.x("UPDATE inbox_conversations SET last_message_at=?, unread_agent=unread_agent+1, "
            "status=CASE WHEN status IN ('resolved','snoozed') THEN 'open' ELSE status END "
            "WHERE id=?", (now, conv["id"]))
    elif sender_type == "agent" and not private:
        c.x("UPDATE inbox_conversations SET last_message_at=?, unread_contact=unread_contact+1,"
            " first_reply_at=COALESCE(first_reply_at, ?) WHERE id=?", (now, now, conv["id"]))
    else:
        c.x("UPDATE inbox_conversations SET last_message_at=? WHERE id=?", (now, conv["id"]))
    return mid


# ═══════════════════════════ agent API ═══════════════════════════
@bp.get("/api/apps/inbox/state")
@c.member_required()
def state():
    user, org, role = c.ctx()
    _ensure_default_channel(org["id"])
    channels = c.q("SELECT * FROM inbox_channels WHERE org_id=? ORDER BY id", (org["id"],))
    for ch in channels:
        ch["settings"] = _settings(ch)
    counts = c.one(
        "SELECT SUM(status='open') AS open, SUM(status='pending') AS pending, "
        "SUM(status='resolved') AS resolved, SUM(status='snoozed') AS snoozed, "
        "SUM(status!='resolved' AND assignee_id=?) AS mine, "
        "SUM(status!='resolved' AND assignee_id IS NULL) AS unassigned "
        "FROM inbox_conversations WHERE org_id=?", (user["id"], org["id"]))
    return jsonify({
        "me": {"id": user["id"], "name": user["name"], "role": role},
        "channels": channels,
        "labels": c.q("SELECT * FROM inbox_labels WHERE org_id=? ORDER BY title", (org["id"],)),
        "canned": c.q("SELECT * FROM inbox_canned WHERE org_id=? ORDER BY short_code",
                      (org["id"],)),
        "members": c.org_members(org["id"]),
        "counts": {k: (counts[k] or 0) for k in counts},
        "ai": bool(c.ai_config()["api_key"]),
    })


@bp.get("/api/apps/inbox/conversations")
@c.member_required()
def list_conversations():
    user, org, _ = c.ctx()
    # wake snoozed conversations whose time has come
    c.x("UPDATE inbox_conversations SET status='open', snoozed_until=NULL WHERE org_id=? "
        "AND status='snoozed' AND snoozed_until IS NOT NULL AND snoozed_until<=?",
        (org["id"], c.now_iso()))
    status = request.args.get("status", "open")
    assignee = request.args.get("assignee", "all")
    sql = ("SELECT cv.*, ct.name AS contact_name, ct.email AS contact_email, "
           "ch.name AS channel_name, ch.kind AS channel_kind, u.name AS assignee_name, "
           "(SELECT body FROM inbox_messages m WHERE m.conversation_id=cv.id "
           " ORDER BY m.id DESC LIMIT 1) AS last_body, "
           "(SELECT sender_type FROM inbox_messages m WHERE m.conversation_id=cv.id "
           " ORDER BY m.id DESC LIMIT 1) AS last_sender "
           "FROM inbox_conversations cv LEFT JOIN inbox_contacts ct ON ct.id=cv.contact_id "
           "LEFT JOIN inbox_channels ch ON ch.id=cv.channel_id "
           "LEFT JOIN users u ON u.id=cv.assignee_id WHERE cv.org_id=?")
    args = [org["id"]]
    if status in STATUSES:
        sql += " AND cv.status=?"
        args.append(status)
    if assignee == "me":
        sql += " AND cv.assignee_id=?"
        args.append(user["id"])
    elif assignee == "unassigned":
        sql += " AND cv.assignee_id IS NULL"
    if request.args.get("channel"):
        sql += " AND cv.channel_id=?"
        args.append(c.as_int(request.args.get("channel")))
    if request.args.get("label"):
        sql += " AND cv.labels LIKE ?"
        args.append('%"' + c.s(request.args.get("label"), 60).replace('"', "") + '"%')
    term = c.s(request.args.get("q"), 100)
    if term:
        like = f"%{term}%"
        sql += (" AND (ct.name LIKE ? OR ct.email LIKE ? OR cv.subject LIKE ? OR EXISTS "
                "(SELECT 1 FROM inbox_messages m WHERE m.conversation_id=cv.id AND m.body LIKE ?))")
        args += [like, like, like, like]
    sql += " ORDER BY COALESCE(cv.last_message_at, cv.created_at) DESC LIMIT 200"
    return jsonify({"conversations": [_serialize_conv(r) for r in c.q(sql, args)]})


@bp.get("/api/apps/inbox/conversations/<int:conv_id>")
@c.member_required()
def get_conversation(conv_id):
    _, org, _ = c.ctx()
    conv = _conv_row(conv_id, org["id"])
    if not conv:
        abort(404)
    after = c.as_int(request.args.get("after"), 0)
    messages = c.q("SELECT m.*, u.name AS agent_name FROM inbox_messages m "
                   "LEFT JOIN users u ON u.id=m.sender_id AND m.sender_type='agent' "
                   "WHERE m.conversation_id=? AND m.id>? ORDER BY m.id LIMIT 500",
                   (conv_id, after))
    if conv["unread_agent"]:
        c.x("UPDATE inbox_conversations SET unread_agent=0 WHERE id=?", (conv_id,))
    contact = c.one("SELECT * FROM inbox_contacts WHERE id=?", (conv["contact_id"],))
    if contact:
        contact["attrs"] = c.jload(contact["attrs"], {})
        contact.pop("visitor_token", None)
        contact["previous"] = c.q(
            "SELECT id,status,created_at,subject FROM inbox_conversations WHERE contact_id=? "
            "AND id!=? ORDER BY id DESC LIMIT 10", (contact["id"], conv_id))
    channel = c.one("SELECT id,name,kind FROM inbox_channels WHERE id=?", (conv["channel_id"],))
    return jsonify({"conversation": _serialize_conv(conv), "messages": messages,
                    "contact": contact, "channel": channel})


@bp.post("/api/apps/inbox/conversations/<int:conv_id>/messages")
@c.member_required(write=True)
def agent_message(conv_id):
    user, org, _ = c.ctx()
    conv = _conv_row(conv_id, org["id"])
    if not conv:
        abort(404)
    data = c.body()
    text = c.s(data.get("body"), 8000)
    if not text:
        return c.err("Message is empty.")
    private = bool(data.get("private"))
    mid = _add_message(conv, "agent", user["id"], text, private)
    if not conv["assignee_id"] and not private:
        c.x("UPDATE inbox_conversations SET assignee_id=? WHERE id=?", (user["id"], conv_id))
    if not private:
        _deliver_outbound(conv, text, user)
    return jsonify({"ok": True, "id": mid}), 201


def _deliver_outbound(conv, text, user):
    channel = c.one("SELECT * FROM inbox_channels WHERE id=?", (conv["channel_id"],))
    contact = c.one("SELECT * FROM inbox_contacts WHERE id=?", (conv["contact_id"],))
    if not channel or not contact:
        return
    settings = _settings(channel)
    if channel["kind"] == "api" and settings.get("webhook_url"):
        result = saas._ctx["safe_outbound_url"](settings["webhook_url"])
        if result:
            payload = {"event": "message.created", "conversation_id": conv["id"],
                       "contact": {"identifier": contact["identifier"], "email": contact["email"],
                                   "name": contact["name"]},
                       "message": {"body": text, "sender": user["name"] or "Agent",
                                   "created_at": c.now_iso()}}
            c.run_background(_post_webhook, settings["webhook_url"], payload)
    elif channel["kind"] == "website" and contact["email"] and settings.get("email_replies"):
        last_seen = contact["last_seen"] or ""
        try:
            idle = (datetime.now(timezone.utc) - datetime.fromisoformat(last_seen)) \
                > timedelta(minutes=3)
        except Exception:
            idle = True
        if idle:
            saas.send_or_queue_email(
                contact["email"], f"New reply from {channel['name']}",
                f"Hi {contact['name'] or 'there'},\n\n{text}\n\n"
                "Reply in the chat window on our website to continue the conversation.")


def _post_webhook(url, payload):
    status, _h, _b, error = c.http_call(
        url, "POST", {"Content-Type": "application/json"}, json.dumps(payload).encode(), 10)
    if error:
        saas.log_automation("inbox", f"Webhook delivery failed: {error}", "error")


@bp.patch("/api/apps/inbox/conversations/<int:conv_id>")
@c.member_required(write=True)
def update_conversation(conv_id):
    user, org, _ = c.ctx()
    conv = _conv_row(conv_id, org["id"])
    if not conv:
        abort(404)
    data = c.body()
    sets, args, notes = [], [], []
    if "status" in data and data["status"] in STATUSES:
        sets.append("status=?")
        args.append(data["status"])
        if data["status"] == "resolved":
            sets.append("resolved_at=?")
            args.append(c.now_iso())
        if data["status"] == "snoozed":
            until = c.s(data.get("snoozed_until"), 40) or \
                (datetime.now(timezone.utc) + timedelta(hours=4)).isoformat(timespec="seconds")
            sets.append("snoozed_until=?")
            args.append(until)
        notes.append(f"Status changed to {data['status']}")
    if "assignee_id" in data:
        aid = data.get("assignee_id")
        if aid in (None, "", 0, "0"):
            sets.append("assignee_id=NULL")
            notes.append("Unassigned")
        else:
            aid = c.as_int(aid)
            if not c.is_member(org["id"], aid):
                return c.err("Assignee must be a workspace member.")
            sets.append("assignee_id=?")
            args.append(aid)
            member = c.one("SELECT name,email FROM users WHERE id=?", (aid,))
            notes.append(f"Assigned to {member['name'] or member['email']}")
            if aid != user["id"]:
                c.notify(aid, org["id"], "inbox", "Conversation assigned to you",
                         f"Conversation #{conv_id}", f"/apps/inbox#c{conv_id}")
    if "priority" in data and data["priority"] in PRIORITIES:
        sets.append("priority=?")
        args.append(data["priority"])
        notes.append(f"Priority set to {data['priority']}")
    if "labels" in data and isinstance(data["labels"], list):
        labels = sorted({c.s(l, 40) for l in data["labels"] if c.s(l, 40)})[:20]
        sets.append("labels=?")
        args.append(json.dumps(labels))
    if "subject" in data:
        sets.append("subject=?")
        args.append(c.s(data["subject"], 200))
    if not sets:
        return c.err("Nothing to update.")
    c.x(f"UPDATE inbox_conversations SET {', '.join(sets)} WHERE id=?", (*args, conv_id))
    for note in notes:
        c.x("INSERT INTO inbox_messages (org_id,conversation_id,sender_type,sender_id,body,"
            "private,created_at) VALUES (?,?,?,?,?,1,?)",
            (org["id"], conv_id, "system", user["id"],
             f"{note} by {user['name'] or user['email']}", c.now_iso()))
    return jsonify({"ok": True, "conversation": _serialize_conv(_conv_row(conv_id, org["id"]))})


@bp.post("/api/apps/inbox/conversations")
@c.member_required(write=True)
def create_conversation():
    """Start an outbound conversation with a contact (email delivery when configured)."""
    user, org, _ = c.ctx()
    data = c.body()
    email = c.s(data.get("email"), 160).lower()
    text = c.s(data.get("body"), 8000)
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$", email) or not text:
        return c.err("A valid contact email and a message are required.")
    _ensure_default_channel(org["id"])
    channel = c.one("SELECT * FROM inbox_channels WHERE org_id=? AND kind='website' "
                    "ORDER BY id LIMIT 1", (org["id"],)) or \
        c.one("SELECT * FROM inbox_channels WHERE org_id=? ORDER BY id LIMIT 1", (org["id"],))
    contact = c.one("SELECT * FROM inbox_contacts WHERE org_id=? AND lower(email)=?",
                    (org["id"], email))
    if not contact:
        cid = c.x("INSERT INTO inbox_contacts (org_id,name,email,created_at) VALUES (?,?,?,?)",
                  (org["id"], c.s(data.get("name"), 120), email, c.now_iso()))
    else:
        cid = contact["id"]
    conv_id = c.x("INSERT INTO inbox_conversations (org_id,channel_id,contact_id,status,"
                  "assignee_id,subject,created_at,last_message_at) VALUES (?,?,?,?,?,?,?,?)",
                  (org["id"], channel["id"], cid, "open", user["id"],
                   c.s(data.get("subject"), 200), c.now_iso(), c.now_iso()))
    conv = _conv_row(conv_id, org["id"])
    _add_message(conv, "agent", user["id"], text)
    delivery = saas.send_or_queue_email(email, c.s(data.get("subject"), 200) or
                                        f"Message from {org['name']}", text)
    return jsonify({"ok": True, "id": conv_id, "email_delivery": delivery}), 201


@bp.post("/api/apps/inbox/conversations/<int:conv_id>/suggest")
@c.member_required(write=True)
def suggest_reply(conv_id):
    _, org, _ = c.ctx()
    conv = _conv_row(conv_id, org["id"])
    if not conv:
        abort(404)
    msgs = c.q("SELECT sender_type, body FROM inbox_messages WHERE conversation_id=? AND "
               "private=0 AND sender_type IN ('contact','agent') ORDER BY id DESC LIMIT 16",
               (conv_id,))
    if not msgs:
        return c.err("There are no messages to reply to yet.")
    transcript = "\n".join(f"{'Customer' if m['sender_type'] == 'contact' else 'Agent'}: "
                           f"{m['body']}" for m in reversed(msgs))
    mode = c.s(c.body().get("mode"), 20) or "reply"
    system = {
        "reply": "You are a friendly, concise customer-support agent. Draft the next agent "
                 "reply to the conversation. Do not invent facts, prices or policies; when "
                 "unsure, ask a clarifying question. Reply with the message text only.",
        "summary": "Summarise this support conversation in 3-5 bullet points: the customer's "
                   "issue, what was tried, and the next action.",
    }.get(mode, "")
    if not system:
        return c.err("Unknown mode.")
    text, error = c.ai_complete(org["id"], system, transcript[-8000:], f"inbox.{mode}")
    if error:
        return error
    return jsonify({"ok": True, "text": text})


# ── contacts ────────────────────────────────────────────────────────────────
@bp.get("/api/apps/inbox/contacts")
@c.member_required()
def contacts():
    _, org, _ = c.ctx()
    term = c.s(request.args.get("q"), 100)
    sql = ("SELECT ct.id,ct.name,ct.email,ct.phone,ct.company,ct.last_seen,ct.created_at,"
           "(SELECT COUNT(*) FROM inbox_conversations cv WHERE cv.contact_id=ct.id) AS conversations "
           "FROM inbox_contacts ct WHERE ct.org_id=?")
    args = [org["id"]]
    if term:
        sql += " AND (ct.name LIKE ? OR ct.email LIKE ? OR ct.phone LIKE ? OR ct.company LIKE ?)"
        args += [f"%{term}%"] * 4
    sql += " ORDER BY COALESCE(ct.last_seen, ct.created_at) DESC LIMIT 300"
    return jsonify({"contacts": c.q(sql, args)})


@bp.put("/api/apps/inbox/contacts/<int:contact_id>")
@c.member_required(write=True)
def update_contact(contact_id):
    _, org, _ = c.ctx()
    if not c.one("SELECT id FROM inbox_contacts WHERE id=? AND org_id=?", (contact_id, org["id"])):
        abort(404)
    data = c.body()
    c.x("UPDATE inbox_contacts SET name=?, email=?, phone=?, company=?, notes=? WHERE id=?",
        (c.s(data.get("name"), 120), c.s(data.get("email"), 160).lower(),
         c.s(data.get("phone"), 40), c.s(data.get("company"), 160),
         c.s(data.get("notes"), 4000), contact_id))
    return jsonify({"ok": True})


@bp.delete("/api/apps/inbox/contacts/<int:contact_id>")
@c.member_required(manage=True)
def delete_contact(contact_id):
    user, org, _ = c.ctx()
    if not c.one("SELECT id FROM inbox_contacts WHERE id=? AND org_id=?", (contact_id, org["id"])):
        abort(404)
    for conv in c.q("SELECT id FROM inbox_conversations WHERE contact_id=?", (contact_id,)):
        c.x("DELETE FROM inbox_messages WHERE conversation_id=?", (conv["id"],))
    c.x("DELETE FROM inbox_conversations WHERE contact_id=?", (contact_id,))
    c.x("DELETE FROM inbox_contacts WHERE id=?", (contact_id,))
    c.audit("user", user["id"], "inbox.contact.delete", "inbox_contact", contact_id)
    return jsonify({"ok": True})


# ── channels, canned responses, labels ─────────────────────────────────────
def _channel_settings_from(data, existing=None):
    settings = dict(existing or {})
    color = c.s(data.get("color"), 9)
    if re.match(r"^#[0-9a-fA-F]{6}$", color):
        settings["color"] = color
    for key, limit in (("greeting", 300), ("away_message", 300), ("allowed_domains", 600),
                       ("webhook_url", 500)):
        if key in data:
            settings[key] = c.s(data.get(key), limit)
    for key in ("require_email", "email_replies"):
        if key in data:
            settings[key] = bool(data.get(key))
    return settings


@bp.post("/api/apps/inbox/channels")
@c.member_required(manage=True)
def create_channel():
    _, org, _ = c.ctx()
    data = c.body()
    kind = data.get("kind") if data.get("kind") in ("website", "api") else "website"
    name = c.s(data.get("name"), 80) or ("Website chat" if kind == "website" else "API channel")
    settings = _channel_settings_from(data, {"color": "#22d3ee",
                                             "greeting": "Hi there! How can we help?"})
    if settings.get("webhook_url") and not saas._ctx["safe_outbound_url"](settings["webhook_url"]):
        return c.err("Webhook URL must be a public https URL.")
    cid = c.x("INSERT INTO inbox_channels (org_id,name,kind,token,settings,active,created_at) "
              "VALUES (?,?,?,?,?,1,?)",
              (org["id"], name, kind, c.token(18), json.dumps(settings), c.now_iso()))
    return jsonify({"ok": True, "id": cid}), 201


@bp.put("/api/apps/inbox/channels/<int:channel_id>")
@c.member_required(manage=True)
def update_channel(channel_id):
    _, org, _ = c.ctx()
    ch = c.one("SELECT * FROM inbox_channels WHERE id=? AND org_id=?", (channel_id, org["id"]))
    if not ch:
        abort(404)
    data = c.body()
    settings = _channel_settings_from(data, _settings(ch))
    if settings.get("webhook_url") and not saas._ctx["safe_outbound_url"](settings["webhook_url"]):
        return c.err("Webhook URL must be a public https URL.")
    c.x("UPDATE inbox_channels SET name=?, settings=?, active=? WHERE id=?",
        (c.s(data.get("name"), 80) or ch["name"], json.dumps(settings),
         1 if data.get("active", ch["active"]) else 0, channel_id))
    return jsonify({"ok": True})


@bp.post("/api/apps/inbox/channels/<int:channel_id>/rotate")
@c.member_required(manage=True)
def rotate_channel(channel_id):
    _, org, _ = c.ctx()
    if not c.one("SELECT id FROM inbox_channels WHERE id=? AND org_id=?", (channel_id, org["id"])):
        abort(404)
    new = c.token(18)
    c.x("UPDATE inbox_channels SET token=? WHERE id=?", (new, channel_id))
    return jsonify({"ok": True, "token": new})


@bp.delete("/api/apps/inbox/channels/<int:channel_id>")
@c.member_required(manage=True)
def delete_channel(channel_id):
    _, org, _ = c.ctx()
    if not c.one("SELECT id FROM inbox_channels WHERE id=? AND org_id=?", (channel_id, org["id"])):
        abort(404)
    if c.one("SELECT COUNT(*) AS n FROM inbox_conversations WHERE channel_id=?",
             (channel_id,))["n"]:
        c.x("UPDATE inbox_channels SET active=0 WHERE id=?", (channel_id,))
        return jsonify({"ok": True, "note": "Channel has conversations, so it was deactivated "
                                            "instead of deleted."})
    c.x("DELETE FROM inbox_channels WHERE id=?", (channel_id,))
    return jsonify({"ok": True})


@bp.post("/api/apps/inbox/canned")
@c.member_required(write=True)
def create_canned():
    _, org, _ = c.ctx()
    data = c.body()
    code = re.sub(r"[^a-z0-9_-]", "", c.s(data.get("short_code"), 40).lower())
    content = c.s(data.get("content"), 4000)
    if not code or not content:
        return c.err("Short code and content are required.")
    cid = c.x("INSERT INTO inbox_canned (org_id,short_code,content,created_at) VALUES (?,?,?,?)",
              (org["id"], code, content, c.now_iso()))
    return jsonify({"ok": True, "id": cid}), 201


@bp.delete("/api/apps/inbox/canned/<int:item_id>")
@c.member_required(write=True)
def delete_canned(item_id):
    _, org, _ = c.ctx()
    c.x("DELETE FROM inbox_canned WHERE id=? AND org_id=?", (item_id, org["id"]))
    return jsonify({"ok": True})


@bp.post("/api/apps/inbox/labels")
@c.member_required(write=True)
def create_label():
    _, org, _ = c.ctx()
    data = c.body()
    title = re.sub(r"[^a-z0-9 _-]", "", c.s(data.get("title"), 40).lower()).strip()
    color = c.s(data.get("color"), 9)
    if not title:
        return c.err("Label title is required.")
    if not re.match(r"^#[0-9a-fA-F]{6}$", color):
        color = "#22d3ee"
    if c.one("SELECT id FROM inbox_labels WHERE org_id=? AND title=?", (org["id"], title)):
        return c.err("That label already exists.")
    lid = c.x("INSERT INTO inbox_labels (org_id,title,color) VALUES (?,?,?)",
              (org["id"], title, color))
    return jsonify({"ok": True, "id": lid}), 201


@bp.delete("/api/apps/inbox/labels/<int:label_id>")
@c.member_required(write=True)
def delete_label(label_id):
    _, org, _ = c.ctx()
    c.x("DELETE FROM inbox_labels WHERE id=? AND org_id=?", (label_id, org["id"]))
    return jsonify({"ok": True})


@bp.get("/api/apps/inbox/reports")
@c.member_required()
def reports():
    _, org, _ = c.ctx()
    since = (datetime.now(timezone.utc) - timedelta(days=13)).date().isoformat()
    daily = c.q("SELECT substr(created_at,1,10) AS day, COUNT(*) AS n FROM inbox_conversations "
                "WHERE org_id=? AND substr(created_at,1,10)>=? GROUP BY day ORDER BY day",
                (org["id"], since))
    rows = c.q("SELECT created_at, first_reply_at, resolved_at FROM inbox_conversations "
               "WHERE org_id=? AND first_reply_at IS NOT NULL", (org["id"],))
    waits = []
    for r in rows:
        try:
            waits.append((datetime.fromisoformat(r["first_reply_at"]) -
                           datetime.fromisoformat(r["created_at"])).total_seconds())
        except Exception:
            pass
    agents = c.q("SELECT u.id, u.name, u.email, "
                 "SUM(cv.status!='resolved') AS open, SUM(cv.status='resolved') AS resolved "
                 "FROM inbox_conversations cv JOIN users u ON u.id=cv.assignee_id "
                 "WHERE cv.org_id=? GROUP BY u.id ORDER BY resolved DESC", (org["id"],))
    totals = c.one("SELECT COUNT(*) AS conversations, SUM(status='resolved') AS resolved, "
                   "(SELECT COUNT(*) FROM inbox_messages WHERE org_id=? AND sender_type='contact')"
                   " AS incoming, (SELECT COUNT(*) FROM inbox_messages WHERE org_id=? AND "
                   "sender_type='agent' AND private=0) AS outgoing "
                   "FROM inbox_conversations WHERE org_id=?", (org["id"],) * 3)
    return jsonify({"daily": daily, "agents": agents,
                    "totals": {k: (totals[k] or 0) for k in totals},
                    "avg_first_response_sec": int(sum(waits) / len(waits)) if waits else None,
                    "replied": len(waits)})


# ═══════════════════════════ public widget API (CORS) ═══════════════════════════
def _cors(resp, origin=None):
    resp.headers["Access-Control-Allow-Origin"] = origin or "*"
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type, X-Visitor-Token"
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, OPTIONS"
    resp.headers["Access-Control-Max-Age"] = "600"
    resp.headers["Vary"] = "Origin"
    return resp


def _public_channel(tok):
    ch = c.one("SELECT * FROM inbox_channels WHERE token=? AND active=1", (tok,))
    if not ch:
        return None, "Unknown or inactive inbox."
    allowed = [d.strip().lower() for d in (_settings(ch).get("allowed_domains") or "").split(",")
               if d.strip()]
    origin = request.headers.get("Origin") or ""
    if allowed and origin:
        host = (urlparse(origin).hostname or "").lower()
        own = (request.host.split(":")[0] or "").lower()
        if host != own and not any(host == d or host.endswith("." + d) for d in allowed):
            return None, "This website is not allowed to use the chat widget."
    return ch, ""


def _pub(payload, status=200):
    resp = jsonify(payload)
    resp.status_code = status
    return _cors(resp)


def _visitor(ch):
    vt = c.s(request.headers.get("X-Visitor-Token") or request.args.get("vt"), 80)
    if not vt:
        return None
    return c.one("SELECT * FROM inbox_contacts WHERE org_id=? AND visitor_token=?",
                 (ch["org_id"], vt))


@bp.route("/api/inbox-public/<tok>/<path:rest>", methods=["OPTIONS"])
def public_preflight(tok, rest):
    return _cors(Response(status=204))


@bp.get("/api/inbox-public/<tok>/config")
def public_config(tok):
    ch, why = _public_channel(tok)
    if not ch:
        return _pub({"error": why}, 404)
    st = _settings(ch)
    org = c.one("SELECT name FROM orgs WHERE id=?", (ch["org_id"],))
    return _pub({"name": ch["name"], "org": org["name"] if org else "",
                 "color": st.get("color", "#22d3ee"), "greeting": st.get("greeting", ""),
                 "away_message": st.get("away_message", ""),
                 "require_email": bool(st.get("require_email")), "kind": ch["kind"]})


@bp.post("/api/inbox-public/<tok>/session")
def public_session(tok):
    ch, why = _public_channel(tok)
    if not ch:
        return _pub({"error": why}, 404)
    contact = _visitor(ch)
    if not contact:
        if c.rate_limited("inbox-session", 30, 3600):
            return _pub({"error": "Too many sessions. Try again later."}, 429)
        vt = c.token(24)
        cid = c.x("INSERT INTO inbox_contacts (org_id,visitor_token,attrs,last_seen,created_at) "
                  "VALUES (?,?,?,?,?)", (ch["org_id"], vt,
                                         json.dumps({"referrer": c.s(request.headers.get("Referer"), 300),
                                                     "user_agent": c.s(request.headers.get("User-Agent"), 300)}),
                                         c.now_iso(), c.now_iso()))
        contact = c.one("SELECT * FROM inbox_contacts WHERE id=?", (cid,))
    else:
        c.x("UPDATE inbox_contacts SET last_seen=? WHERE id=?", (c.now_iso(), contact["id"]))
    return _pub({"visitor_token": contact["visitor_token"], "name": contact["name"],
                 "email": contact["email"]})


@bp.put("/api/inbox-public/<tok>/contact")
def public_identify(tok):
    ch, why = _public_channel(tok)
    if not ch:
        return _pub({"error": why}, 404)
    contact = _visitor(ch)
    if not contact:
        return _pub({"error": "Session expired."}, 401)
    data = c.body()
    email = c.s(data.get("email"), 160).lower()
    if email and not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$", email):
        return _pub({"error": "Please enter a valid email."}, 400)
    c.x("UPDATE inbox_contacts SET name=COALESCE(NULLIF(?,''),name), "
        "email=COALESCE(NULLIF(?,''),email) WHERE id=?",
        (c.s(data.get("name"), 120), email, contact["id"]))
    return _pub({"ok": True})


def _open_conversation(ch, contact, create=False):
    conv = c.one("SELECT * FROM inbox_conversations WHERE contact_id=? AND channel_id=? "
                 "ORDER BY id DESC LIMIT 1", (contact["id"], ch["id"]))
    if conv or not create:
        return conv
    cid = c.x("INSERT INTO inbox_conversations (org_id,channel_id,contact_id,status,created_at,"
              "last_message_at) VALUES (?,?,?,'open',?,?)",
              (ch["org_id"], ch["id"], contact["id"], c.now_iso(), c.now_iso()))
    return c.one("SELECT * FROM inbox_conversations WHERE id=?", (cid,))


@bp.get("/api/inbox-public/<tok>/messages")
def public_messages(tok):
    ch, why = _public_channel(tok)
    if not ch:
        return _pub({"error": why}, 404)
    contact = _visitor(ch)
    if not contact:
        return _pub({"error": "Session expired."}, 401)
    c.x("UPDATE inbox_contacts SET last_seen=? WHERE id=?", (c.now_iso(), contact["id"]))
    conv = _open_conversation(ch, contact)
    if not conv:
        return _pub({"messages": [], "status": None, "unread": 0})
    after = c.as_int(request.args.get("after"), 0)
    rows = c.q("SELECT m.id, m.sender_type, m.body, m.created_at, u.name AS agent_name "
               "FROM inbox_messages m LEFT JOIN users u ON u.id=m.sender_id AND "
               "m.sender_type='agent' WHERE m.conversation_id IN (SELECT id FROM "
               "inbox_conversations WHERE contact_id=? AND channel_id=?) AND m.private=0 "
               "AND m.sender_type IN ('contact','agent','bot') AND m.id>? ORDER BY m.id LIMIT 300",
               (contact["id"], ch["id"], after))
    if request.args.get("read") == "1" and conv["unread_contact"]:
        c.x("UPDATE inbox_conversations SET unread_contact=0 WHERE id=?", (conv["id"],))
    return _pub({"messages": rows, "status": conv["status"], "unread": conv["unread_contact"]})


@bp.post("/api/inbox-public/<tok>/messages")
def public_send(tok):
    ch, why = _public_channel(tok)
    if not ch:
        return _pub({"error": why}, 404)
    contact = _visitor(ch)
    if not contact:
        return _pub({"error": "Session expired."}, 401)
    if c.rate_limited("inbox-msg", 40, 600):
        return _pub({"error": "You are sending messages too quickly."}, 429)
    text = c.s(c.body().get("body"), 4000)
    if not text:
        return _pub({"error": "Message is empty."}, 400)
    if _settings(ch).get("require_email") and not contact["email"]:
        return _pub({"error": "Please share your email first.", "code": "email_required"}, 400)
    conv = _open_conversation(ch, contact, create=True)
    if conv["status"] == "resolved" and conv["resolved_at"]:
        try:
            age = datetime.now(timezone.utc) - datetime.fromisoformat(conv["resolved_at"])
        except Exception:
            age = timedelta(days=1)
        if age > timedelta(hours=1):
            cid = c.x("INSERT INTO inbox_conversations (org_id,channel_id,contact_id,status,"
                      "created_at,last_message_at) VALUES (?,?,?,'open',?,?)",
                      (ch["org_id"], ch["id"], contact["id"], c.now_iso(), c.now_iso()))
            conv = c.one("SELECT * FROM inbox_conversations WHERE id=?", (cid,))
    first = not c.one("SELECT id FROM inbox_messages WHERE conversation_id=? LIMIT 1",
                      (conv["id"],))
    mid = _add_message(conv, "contact", contact["id"], text)
    if first:
        label = contact["name"] or contact["email"] or f"Visitor #{contact['id']}"
        saas.notify_org_admins(ch["org_id"], "inbox", f"New chat from {label}", text[:180],
                               f"/apps/inbox#c{conv['id']}")
        if conv["assignee_id"]:
            c.notify(conv["assignee_id"], ch["org_id"], "inbox", "New message", text[:180],
                     f"/apps/inbox#c{conv['id']}")
    return _pub({"ok": True, "id": mid}, 201)


@bp.post("/api/inbox-public/<tok>/incoming")
def api_incoming(tok):
    """API channel: other systems push customer messages here (token = secret)."""
    ch = c.one("SELECT * FROM inbox_channels WHERE token=? AND active=1 AND kind='api'", (tok,))
    if not ch:
        return _pub({"error": "Unknown API channel."}, 404)
    if c.rate_limited("inbox-api", 300, 600):
        return _pub({"error": "Rate limit exceeded."}, 429)
    data = c.body()
    who = data.get("contact") or {}
    identifier = c.s(who.get("identifier") or who.get("email") or who.get("phone"), 160)
    text = c.s(data.get("body") or data.get("message"), 8000)
    if not identifier or not text:
        return _pub({"error": "contact.identifier (or email/phone) and body are required."}, 400)
    contact = c.one("SELECT * FROM inbox_contacts WHERE org_id=? AND identifier=?",
                    (ch["org_id"], identifier))
    if not contact:
        cid = c.x("INSERT INTO inbox_contacts (org_id,name,email,phone,identifier,last_seen,"
                  "created_at) VALUES (?,?,?,?,?,?,?)",
                  (ch["org_id"], c.s(who.get("name"), 120), c.s(who.get("email"), 160).lower(),
                   c.s(who.get("phone"), 40), identifier, c.now_iso(), c.now_iso()))
        contact = c.one("SELECT * FROM inbox_contacts WHERE id=?", (cid,))
    conv = c.one("SELECT * FROM inbox_conversations WHERE contact_id=? AND channel_id=? AND "
                 "status!='resolved' ORDER BY id DESC LIMIT 1", (contact["id"], ch["id"]))
    if not conv:
        cid = c.x("INSERT INTO inbox_conversations (org_id,channel_id,contact_id,status,subject,"
                  "created_at,last_message_at) VALUES (?,?,?,'open',?,?,?)",
                  (ch["org_id"], ch["id"], contact["id"], c.s(data.get("subject"), 200),
                   c.now_iso(), c.now_iso()))
        conv = c.one("SELECT * FROM inbox_conversations WHERE id=?", (cid,))
        saas.notify_org_admins(ch["org_id"], "inbox", f"New conversation via {ch['name']}",
                               text[:180], f"/apps/inbox#c{conv['id']}")
    mid = _add_message(conv, "contact", contact["id"], text)
    return _pub({"ok": True, "conversation_id": conv["id"], "message_id": mid}, 201)


@bp.get("/inbox-widget.js")
def widget_js():
    path = os.path.join(ROOT, "js", "apps", "inbox-widget.js")
    resp = send_file(path, mimetype="application/javascript", max_age=300)
    return _cors(resp)
