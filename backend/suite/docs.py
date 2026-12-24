"""Docs & wiki — nested pages, a block editor and grid/board databases (AppFlowy-style).

Doc content is a list of typed blocks whose inline HTML is sanitised on the
server with a strict allow-list, so shared pages can render it safely.
"""
import html
import json
import os
import re

from flask import Blueprint, Response, abort, jsonify, render_template, request, send_file

import saas

from . import common as c

bp = Blueprint("suite_docs", __name__)
bp.before_request(c.guard)

SCHEMA = """
CREATE TABLE IF NOT EXISTS docs_pages (
    id INTEGER PRIMARY KEY, org_id INTEGER, parent_id INTEGER, kind TEXT DEFAULT 'doc',
    title TEXT DEFAULT '', icon TEXT DEFAULT '', content TEXT DEFAULT '{}',
    position REAL DEFAULT 0, trashed_at TEXT, share_token TEXT, created_by INTEGER,
    updated_by INTEGER, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS docs_rows (
    id INTEGER PRIMARY KEY, org_id INTEGER, page_id INTEGER, cells TEXT DEFAULT '{}',
    position REAL DEFAULT 0, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS docs_favorites (
    user_id INTEGER, page_id INTEGER, PRIMARY KEY (user_id, page_id));
CREATE TABLE IF NOT EXISTS docs_files (
    id INTEGER PRIMARY KEY, org_id INTEGER, page_id INTEGER, stored TEXT, mime TEXT,
    size INTEGER, created_at TEXT);
CREATE INDEX IF NOT EXISTS idx_docs_pages_org ON docs_pages(org_id, parent_id);
CREATE INDEX IF NOT EXISTS idx_docs_rows_page ON docs_rows(page_id, position);
"""

BLOCK_TYPES = {"p", "h1", "h2", "h3", "bullet", "numbered", "todo", "quote", "code",
               "divider", "callout", "image", "toggle"}
FIELD_TYPES = {"text", "number", "select", "checkbox", "date", "url"}
COLORS = ["#22d3ee", "#a78bfa", "#34d399", "#fbbf24", "#f87171", "#60a5fa", "#f472b6", "#94a3b8"]
IMG_EXT = {".png", ".jpg", ".jpeg", ".gif", ".webp"}


def summary(org_id, user_id):
    row = c.one("SELECT COUNT(*) AS pages, SUM(kind='database') AS dbs FROM docs_pages "
                "WHERE org_id=? AND trashed_at IS NULL", (org_id,))
    return {"docs": {"pages": row["pages"] or 0, "databases": row["dbs"] or 0}}


def _page(pid, org_id, include_trashed=False):
    row = c.one("SELECT * FROM docs_pages WHERE id=? AND org_id=?", (pid, org_id))
    if not row or (row["trashed_at"] and not include_trashed):
        return None
    return row


def _descendants(pid):
    out, frontier = [], [pid]
    while frontier:
        rows = c.q(f"SELECT id FROM docs_pages WHERE parent_id IN ({','.join('?' * len(frontier))})",
                   frontier)
        frontier = [r["id"] for r in rows if r["id"] not in out]
        out += frontier
    return out


def _bid():
    return c.token(6)


def clean_blocks(blocks):
    out = []
    for block in (blocks or [])[:3000]:
        if not isinstance(block, dict):
            continue
        btype = block.get("type") if block.get("type") in BLOCK_TYPES else "p"
        item = {"id": re.sub(r"[^A-Za-z0-9_-]", "", str(block.get("id") or ""))[:24] or _bid(),
                "type": btype}
        if btype == "image":
            src = c.s(block.get("src"), 500)
            if not (re.match(r"^/api/apps/docs/files/\d+$", src) or re.match(r"^https://", src)):
                continue
            item["src"] = src
            item["caption"] = c.sanitize_inline(block.get("caption"), 500)
        elif btype != "divider":
            item["html"] = c.sanitize_inline(block.get("html"), 20000)
        if btype == "todo":
            item["checked"] = bool(block.get("checked"))
        if btype == "callout":
            item["emoji"] = c.s(block.get("emoji"), 8) or "💡"
        if btype == "code":
            item["lang"] = re.sub(r"[^a-z0-9+#-]", "", c.s(block.get("lang"), 20).lower())
        if btype == "toggle":
            item["body"] = c.sanitize_inline(block.get("body"), 20000)
            item["open"] = bool(block.get("open"))
        if block.get("indent"):
            item["indent"] = c.as_int(block.get("indent"), 0, 0, 6)
        out.append(item)
    return out


def clean_fields(fields):
    out, seen = [], set()
    for f in (fields or [])[:40]:
        if not isinstance(f, dict):
            continue
        fid = re.sub(r"[^A-Za-z0-9_-]", "", str(f.get("id") or ""))[:24] or _bid()
        if fid in seen:
            continue
        seen.add(fid)
        ftype = f.get("type") if f.get("type") in FIELD_TYPES else "text"
        field = {"id": fid, "name": c.s(f.get("name"), 80) or "Field", "type": ftype,
                 "width": c.as_int(f.get("width"), 180, 80, 600)}
        if ftype == "select":
            opts = []
            for o in (f.get("options") or [])[:50]:
                if isinstance(o, dict) and c.s(o.get("name"), 60):
                    color = c.s(o.get("color"), 9)
                    opts.append({"id": re.sub(r"[^A-Za-z0-9_-]", "", str(o.get("id") or ""))[:24]
                                 or _bid(), "name": c.s(o.get("name"), 60),
                                 "color": color if re.match(r"^#[0-9a-fA-F]{6}$", color)
                                 else COLORS[len(opts) % len(COLORS)]})
            field["options"] = opts
        out.append(field)
    return out


def _clean_content(kind, content):
    content = content if isinstance(content, dict) else {}
    if kind == "database":
        fields = clean_fields(content.get("fields"))
        if not fields:
            fields = [{"id": "name", "name": "Name", "type": "text", "width": 260}]
        view = content.get("view") if content.get("view") in ("grid", "board") else "grid"
        group = c.s(content.get("group_by"), 24)
        return {"fields": fields, "view": view, "group_by": group}
    return {"blocks": clean_blocks(content.get("blocks"))}


def clean_cells(cells, fields):
    by_id = {f["id"]: f for f in fields}
    out = {}
    for fid, value in (cells or {}).items():
        field = by_id.get(fid)
        if not field:
            continue
        if field["type"] == "checkbox":
            out[fid] = bool(value)
        elif field["type"] == "number":
            out[fid] = None if value in (None, "") else c.as_float(value, 0)
        elif field["type"] == "select":
            ids = {o["id"] for o in field.get("options", [])}
            out[fid] = value if value in ids else ""
        elif field["type"] == "date":
            out[fid] = c.s(value, 10) if re.match(r"^\d{4}-\d{2}-\d{2}$", c.s(value, 10)) else ""
        elif field["type"] == "url":
            val = c.s(value, 500)
            out[fid] = val if (not val or re.match(r"^https?://", val)) else "https://" + val
        else:
            out[fid] = c.s(value, 4000)
    return out


def _default_database():
    status = [{"id": "todo", "name": "To do", "color": "#94a3b8"},
              {"id": "doing", "name": "In progress", "color": "#fbbf24"},
              {"id": "done", "name": "Done", "color": "#34d399"}]
    return {"fields": [{"id": "name", "name": "Name", "type": "text", "width": 260},
                       {"id": "status", "name": "Status", "type": "select", "width": 160,
                        "options": status},
                       {"id": "due", "name": "Due", "type": "date", "width": 140},
                       {"id": "done", "name": "Done", "type": "checkbox", "width": 90}],
            "view": "grid", "group_by": "status"}


def _tree_rows(org_id):
    return c.q("SELECT id,parent_id,kind,title,icon,position,updated_at,share_token IS NOT NULL "
               "AS shared FROM docs_pages WHERE org_id=? AND trashed_at IS NULL "
               "ORDER BY position, id", (org_id,))


# ═══════════════════════════ API ═══════════════════════════
@bp.get("/api/apps/docs/tree")
@c.member_required()
def tree():
    user, org, _ = c.ctx()
    if not c.one("SELECT id FROM docs_pages WHERE org_id=? LIMIT 1", (org["id"],)):
        _seed(org["id"], user["id"])
    favs = [r["page_id"] for r in c.q("SELECT f.page_id FROM docs_favorites f JOIN docs_pages p "
                                       "ON p.id=f.page_id WHERE f.user_id=? AND p.org_id=? AND "
                                       "p.trashed_at IS NULL", (user["id"], org["id"]))]
    trash = c.one("SELECT COUNT(*) AS n FROM docs_pages WHERE org_id=? AND trashed_at IS NOT NULL",
                  (org["id"],))["n"]
    return jsonify({"pages": _tree_rows(org["id"]), "favorites": favs, "trash": trash,
                    "ai": bool(c.ai_config()["api_key"])})


def _seed(org_id, user_id):
    blocks = [
        {"type": "h1", "html": "Welcome to your workspace wiki"},
        {"type": "p", "html": "Pages can be nested, shared publicly and searched. Type "
                              "<code>/</code> on an empty line for the block menu."},
        {"type": "callout", "emoji": "💡",
         "html": "Markdown shortcuts work too: <b># </b>heading, <b>- </b>bullet, "
                 "<b>[] </b>to-do, <b>&gt; </b>quote, <b>```</b> code."},
        {"type": "todo", "html": "Create your first page", "checked": False},
        {"type": "todo", "html": "Invite your team from the client portal", "checked": False},
    ]
    now = c.now_iso()
    c.x("INSERT INTO docs_pages (org_id,parent_id,kind,title,icon,content,position,created_by,"
        "updated_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        (org_id, None, "doc", "Getting started", "👋",
         json.dumps({"blocks": clean_blocks(blocks)}), 1, user_id, user_id, now, now))


@bp.post("/api/apps/docs/pages")
@c.member_required(write=True)
def create_page():
    user, org, _ = c.ctx()
    data = c.body()
    kind = "database" if data.get("kind") == "database" else "doc"
    parent = c.as_int(data.get("parent_id"), 0) or None
    if parent and not _page(parent, org["id"]):
        return c.err("Parent page not found.")
    pos = c.one("SELECT COALESCE(MAX(position),0)+1 AS p FROM docs_pages WHERE org_id=? AND "
                "parent_id IS ?", (org["id"], parent))["p"]
    content = _default_database() if kind == "database" else {"blocks": [{"id": _bid(),
                                                                         "type": "p", "html": ""}]}
    now = c.now_iso()
    pid = c.x("INSERT INTO docs_pages (org_id,parent_id,kind,title,icon,content,position,"
              "created_by,updated_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
              (org["id"], parent, kind, c.s(data.get("title"), 200),
               c.s(data.get("icon"), 8) or ("🗂️" if kind == "database" else "📄"),
               json.dumps(content), pos, user["id"], user["id"], now, now))
    if kind == "database":
        for i in range(3):
            c.x("INSERT INTO docs_rows (org_id,page_id,cells,position,created_at,updated_at) "
                "VALUES (?,?,?,?,?,?)", (org["id"], pid, json.dumps({"status": "todo"}), i,
                                         now, now))
    return jsonify({"ok": True, "id": pid}), 201


@bp.get("/api/apps/docs/pages/<int:pid>")
@c.member_required()
def get_page(pid):
    user, org, _ = c.ctx()
    page = _page(pid, org["id"], include_trashed=True)
    if not page:
        abort(404)
    page["content"] = c.jload(page["content"], {})
    crumbs, cursor, guard = [], page["parent_id"], 0
    while cursor and guard < 20:
        parent = c.one("SELECT id,title,icon,parent_id FROM docs_pages WHERE id=?", (cursor,))
        if not parent:
            break
        crumbs.insert(0, {"id": parent["id"], "title": parent["title"], "icon": parent["icon"]})
        cursor, guard = parent["parent_id"], guard + 1
    rows = []
    if page["kind"] == "database":
        rows = c.q("SELECT id,cells,position FROM docs_rows WHERE page_id=? ORDER BY position, id",
                   (pid,))
        for r in rows:
            r["cells"] = c.jload(r["cells"], {})
    editors = c.q("SELECT u.name, u.email FROM users u WHERE u.id IN (?,?)",
                  (page["created_by"], page["updated_by"]))
    fav = bool(c.one("SELECT 1 FROM docs_favorites WHERE user_id=? AND page_id=?",
                     (user["id"], pid)))
    children = c.q("SELECT id,title,icon,kind FROM docs_pages WHERE parent_id=? AND trashed_at "
                   "IS NULL ORDER BY position, id", (pid,))
    return jsonify({"page": page, "breadcrumbs": crumbs, "rows": rows, "favorite": fav,
                    "editors": editors, "children": children})


@bp.put("/api/apps/docs/pages/<int:pid>")
@c.member_required(write=True)
def save_page(pid):
    user, org, _ = c.ctx()
    page = _page(pid, org["id"])
    if not page:
        abort(404)
    data = c.body()
    sets, args = [], []
    if "title" in data:
        sets.append("title=?")
        args.append(c.s(data.get("title"), 200))
    if "icon" in data:
        sets.append("icon=?")
        args.append(c.s(data.get("icon"), 8))
    if "content" in data:
        content = _clean_content(page["kind"], data.get("content"))
        sets.append("content=?")
        args.append(json.dumps(content))
    if not sets:
        return c.err("Nothing to save.")
    sets += ["updated_by=?", "updated_at=?"]
    args += [user["id"], c.now_iso()]
    c.x(f"UPDATE docs_pages SET {', '.join(sets)} WHERE id=?", (*args, pid))
    return jsonify({"ok": True, "updated_at": c.now_iso()})


@bp.post("/api/apps/docs/pages/<int:pid>/move")
@c.member_required(write=True)
def move_page(pid):
    _, org, _ = c.ctx()
    if not _page(pid, org["id"]):
        abort(404)
    data = c.body()
    parent = c.as_int(data.get("parent_id"), 0) or None
    if parent and (parent == pid or parent in _descendants(pid) or not _page(parent, org["id"])):
        return c.err("A page cannot be moved inside itself.")
    siblings = [r["id"] for r in c.q("SELECT id FROM docs_pages WHERE org_id=? AND parent_id IS ? "
                                     "AND id!=? AND trashed_at IS NULL ORDER BY position, id",
                                     (org["id"], parent, pid))]
    index = c.as_int(data.get("index"), len(siblings), 0, len(siblings))
    siblings.insert(index, pid)
    c.x("UPDATE docs_pages SET parent_id=? WHERE id=?", (parent, pid))
    for i, sid in enumerate(siblings):
        c.x("UPDATE docs_pages SET position=? WHERE id=?", (i + 1, sid))
    return jsonify({"ok": True})


@bp.post("/api/apps/docs/pages/<int:pid>/trash")
@c.member_required(write=True)
def trash_page(pid):
    _, org, _ = c.ctx()
    if not _page(pid, org["id"]):
        abort(404)
    ids = [pid] + _descendants(pid)
    c.x(f"UPDATE docs_pages SET trashed_at=? WHERE id IN ({','.join('?' * len(ids))}) "
        "AND trashed_at IS NULL", (c.now_iso(), *ids))
    return jsonify({"ok": True, "count": len(ids)})


@bp.post("/api/apps/docs/pages/<int:pid>/restore")
@c.member_required(write=True)
def restore_page(pid):
    _, org, _ = c.ctx()
    page = _page(pid, org["id"], include_trashed=True)
    if not page:
        abort(404)
    ids = [pid] + _descendants(pid)
    parent_ok = page["parent_id"] and _page(page["parent_id"], org["id"])
    c.x(f"UPDATE docs_pages SET trashed_at=NULL WHERE id IN ({','.join('?' * len(ids))})", ids)
    if page["parent_id"] and not parent_ok:
        c.x("UPDATE docs_pages SET parent_id=NULL WHERE id=?", (pid,))
    return jsonify({"ok": True})


@bp.delete("/api/apps/docs/pages/<int:pid>")
@c.member_required(write=True)
def delete_page(pid):
    _, org, _ = c.ctx()
    page = _page(pid, org["id"], include_trashed=True)
    if not page:
        abort(404)
    if not page["trashed_at"]:
        return c.err("Move the page to the trash first.")
    ids = [pid] + _descendants(pid)
    marks = ",".join("?" * len(ids))
    for f in c.q(f"SELECT stored FROM docs_files WHERE page_id IN ({marks})", ids):
        c.remove_stored(f["stored"])
    c.x(f"DELETE FROM docs_files WHERE page_id IN ({marks})", ids)
    c.x(f"DELETE FROM docs_rows WHERE page_id IN ({marks})", ids)
    c.x(f"DELETE FROM docs_favorites WHERE page_id IN ({marks})", ids)
    c.x(f"DELETE FROM docs_pages WHERE id IN ({marks})", ids)
    return jsonify({"ok": True})


@bp.get("/api/apps/docs/trash")
@c.member_required()
def trash_list():
    _, org, _ = c.ctx()
    return jsonify({"pages": c.q("SELECT id,title,icon,kind,trashed_at FROM docs_pages WHERE "
                                 "org_id=? AND trashed_at IS NOT NULL ORDER BY trashed_at DESC",
                                 (org["id"],))})


@bp.post("/api/apps/docs/pages/<int:pid>/favorite")
@c.member_required()
def favorite(pid):
    user, org, _ = c.ctx()
    if not _page(pid, org["id"]):
        abort(404)
    if c.one("SELECT 1 FROM docs_favorites WHERE user_id=? AND page_id=?", (user["id"], pid)):
        c.x("DELETE FROM docs_favorites WHERE user_id=? AND page_id=?", (user["id"], pid))
        return jsonify({"ok": True, "favorite": False})
    c.x("INSERT INTO docs_favorites (user_id,page_id) VALUES (?,?)", (user["id"], pid))
    return jsonify({"ok": True, "favorite": True})


@bp.post("/api/apps/docs/pages/<int:pid>/share")
@c.member_required(write=True)
def share(pid):
    _, org, _ = c.ctx()
    page = _page(pid, org["id"])
    if not page:
        abort(404)
    if c.body().get("enabled"):
        tok = page["share_token"] or c.token(16)
        c.x("UPDATE docs_pages SET share_token=? WHERE id=?", (tok, pid))
        return jsonify({"ok": True, "url": f"{request.url_root.rstrip('/')}/d/{tok}"})
    c.x("UPDATE docs_pages SET share_token=NULL WHERE id=?", (pid,))
    return jsonify({"ok": True, "url": None})


@bp.post("/api/apps/docs/pages/<int:pid>/duplicate")
@c.member_required(write=True)
def duplicate(pid):
    user, org, _ = c.ctx()
    page = _page(pid, org["id"])
    if not page:
        abort(404)
    now = c.now_iso()
    new_id = c.x("INSERT INTO docs_pages (org_id,parent_id,kind,title,icon,content,position,"
                 "created_by,updated_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                 (org["id"], page["parent_id"], page["kind"], (page["title"] or "Untitled") +
                  " (copy)", page["icon"], page["content"], page["position"] + 0.5, user["id"],
                  user["id"], now, now))
    for r in c.q("SELECT cells, position FROM docs_rows WHERE page_id=?", (pid,)):
        c.x("INSERT INTO docs_rows (org_id,page_id,cells,position,created_at,updated_at) VALUES "
            "(?,?,?,?,?,?)", (org["id"], new_id, r["cells"], r["position"], now, now))
    return jsonify({"ok": True, "id": new_id}), 201


@bp.get("/api/apps/docs/search")
@c.member_required()
def search():
    _, org, _ = c.ctx()
    term = c.s(request.args.get("q"), 100)
    if len(term) < 2:
        return jsonify({"results": []})
    like = f"%{term}%"
    rows = c.q("SELECT id,title,icon,kind,content FROM docs_pages WHERE org_id=? AND trashed_at "
               "IS NULL AND (title LIKE ? OR content LIKE ?) ORDER BY updated_at DESC LIMIT 30",
               (org["id"], like, like))
    results = []
    for r in rows:
        text = ""
        for b in c.jload(r["content"], {}).get("blocks", []):
            plain = c.strip_tags(b.get("html", ""))
            if term.lower() in plain.lower():
                text = plain[:160]
                break
        results.append({"id": r["id"], "title": r["title"], "icon": r["icon"], "kind": r["kind"],
                        "snippet": text})
    return jsonify({"results": results})


# ── database rows ───────────────────────────────────────────────────────────
def _db_page(pid, org_id):
    page = _page(pid, org_id)
    if not page or page["kind"] != "database":
        return None, []
    return page, c.jload(page["content"], {}).get("fields", [])


@bp.post("/api/apps/docs/pages/<int:pid>/rows")
@c.member_required(write=True)
def add_row(pid):
    _, org, _ = c.ctx()
    page, fields = _db_page(pid, org["id"])
    if not page:
        abort(404)
    cells = clean_cells(c.body().get("cells") or {}, fields)
    pos = c.one("SELECT COALESCE(MAX(position),0)+1 AS p FROM docs_rows WHERE page_id=?",
                (pid,))["p"]
    rid = c.x("INSERT INTO docs_rows (org_id,page_id,cells,position,created_at,updated_at) "
              "VALUES (?,?,?,?,?,?)", (org["id"], pid, json.dumps(cells), pos, c.now_iso(),
                                       c.now_iso()))
    return jsonify({"ok": True, "row": {"id": rid, "cells": cells, "position": pos}}), 201


@bp.patch("/api/apps/docs/rows/<int:rid>")
@c.member_required(write=True)
def update_row(rid):
    _, org, _ = c.ctx()
    row = c.one("SELECT * FROM docs_rows WHERE id=? AND org_id=?", (rid, org["id"]))
    if not row:
        abort(404)
    page, fields = _db_page(row["page_id"], org["id"])
    if not page:
        abort(404)
    cells = c.jload(row["cells"], {})
    cells.update(clean_cells(c.body().get("cells") or {}, fields))
    data = c.body()
    pos = c.as_float(data.get("position"), row["position"]) if "position" in data else \
        row["position"]
    c.x("UPDATE docs_rows SET cells=?, position=?, updated_at=? WHERE id=?",
        (json.dumps(cells), pos, c.now_iso(), rid))
    return jsonify({"ok": True, "row": {"id": rid, "cells": cells, "position": pos}})


@bp.delete("/api/apps/docs/rows/<int:rid>")
@c.member_required(write=True)
def delete_row(rid):
    _, org, _ = c.ctx()
    c.x("DELETE FROM docs_rows WHERE id=? AND org_id=?", (rid, org["id"]))
    return jsonify({"ok": True})


# ── files ───────────────────────────────────────────────────────────────────
@bp.post("/api/apps/docs/upload")
@c.member_required(write=True)
def upload():
    c.allow_upload_size(10)
    _, org, _ = c.ctx()
    pid = c.as_int(request.form.get("page_id"), 0)
    if not _page(pid, org["id"]):
        return c.err("Page not found.", 404)
    saved, problem = c.save_file(request.files.get("file"), "docs", org["id"], IMG_EXT, 8)
    if problem:
        return c.err(problem)
    fid = c.x("INSERT INTO docs_files (org_id,page_id,stored,mime,size,created_at) VALUES "
              "(?,?,?,?,?,?)", (org["id"], pid, saved["stored"], saved["mime"], saved["size"],
                                c.now_iso()))
    return jsonify({"ok": True, "src": f"/api/apps/docs/files/{fid}"}), 201


def _serve_file(row):
    path = c.upload_path(row["stored"])
    if not os.path.isfile(path):
        abort(404)
    resp = send_file(path, mimetype=row["mime"] or "image/png", max_age=3600)
    resp.headers["Content-Security-Policy"] = "default-src 'none'; sandbox"
    return resp


@bp.get("/api/apps/docs/files/<int:fid>")
@c.member_required()
def get_file(fid):
    _, org, _ = c.ctx()
    row = c.one("SELECT * FROM docs_files WHERE id=? AND org_id=?", (fid, org["id"]))
    if not row:
        abort(404)
    return _serve_file(row)


@bp.get("/d/<tok>/files/<int:fid>")
def shared_file(tok, fid):
    page = c.one("SELECT * FROM docs_pages WHERE share_token=? AND trashed_at IS NULL", (tok,))
    if not page:
        abort(404)
    row = c.one("SELECT * FROM docs_files WHERE id=? AND org_id=?", (fid, page["org_id"]))
    if not row:
        abort(404)
    return _serve_file(row)


# ── AI writing ──────────────────────────────────────────────────────────────
AI_ACTIONS = {
    "improve": "Improve the writing of the text: fix grammar, make it clearer and more concise. "
               "Keep the meaning and language. Return only the rewritten text.",
    "summarize": "Summarise the text in a short paragraph followed by 3-5 bullet points "
                 "(lines starting with '- '). Return only the summary.",
    "continue": "Continue writing the text naturally for one or two paragraphs in the same "
                "style and language. Return only the new text.",
    "translate": "Translate the text to {lang}. Return only the translation.",
    "shorter": "Make the text about half as long while keeping the key points. Return only the text.",
    "action_items": "Extract the action items from the text as a list of lines starting with "
                    "'[] '. Return only the list.",
    "explain": "Explain the text simply, as if to a new team member. Return only the explanation.",
}


@bp.post("/api/apps/docs/ai")
@c.member_required(write=True)
def ai():
    _, org, _ = c.ctx()
    data = c.body()
    action = data.get("action")
    if action not in AI_ACTIONS and action != "custom":
        return c.err("Unknown AI action.")
    text = c.s(data.get("text"), 12000)
    if action == "custom":
        prompt = c.s(data.get("prompt"), 1000)
        if not prompt:
            return c.err("Tell the AI what to write.")
        system = ("You are a writing assistant inside a team wiki. Follow the instruction. "
                  "Use plain text; use lines starting with '- ' for bullets and '# ' for "
                  "headings when useful. Return only the content.")
        user_text = f"Instruction: {prompt}\n\nPage context:\n{text[:6000]}"
    else:
        if not text:
            return c.err("There is no text to work with.")
        system = AI_ACTIONS[action].replace("{lang}", c.s(data.get("lang"), 40) or "English")
        user_text = text
    result, error = c.ai_complete(org["id"], system, user_text, f"docs.{action}", 0.5, 1500)
    if error:
        return error
    return jsonify({"ok": True, "text": result})


# ── export & public share ───────────────────────────────────────────────────
def _inline_md(value):
    text = str(value or "")
    text = re.sub(r"<(b|strong)>(.*?)</\1>", r"**\2**", text, flags=re.S)
    text = re.sub(r"<(i|em)>(.*?)</\1>", r"*\2*", text, flags=re.S)
    text = re.sub(r"<(s|strike|del)>(.*?)</\1>", r"~~\2~~", text, flags=re.S)
    text = re.sub(r"<code>(.*?)</code>", r"`\1`", text, flags=re.S)
    text = re.sub(r'<a href="([^"]*)"[^>]*>(.*?)</a>', r"[\2](\1)", text, flags=re.S)
    text = re.sub(r"<br\s*/?>", "\n", text)
    return html.unescape(re.sub(r"<[^>]+>", "", text))


def to_markdown(page, rows=None):
    content = c.jload(page["content"], {})
    lines = [f"# {page['title'] or 'Untitled'}", ""]
    if page["kind"] == "database":
        fields = content.get("fields", [])
        lines.append("| " + " | ".join(f["name"] for f in fields) + " |")
        lines.append("|" + "---|" * len(fields))
        for r in rows or []:
            cells = c.jload(r["cells"], {})
            vals = []
            for f in fields:
                v = cells.get(f["id"], "")
                if f["type"] == "select":
                    v = next((o["name"] for o in f.get("options", []) if o["id"] == v), "")
                elif f["type"] == "checkbox":
                    v = "✓" if v else ""
                vals.append(str(v if v is not None else "").replace("|", "\\|"))
            lines.append("| " + " | ".join(vals) + " |")
        return "\n".join(lines) + "\n"
    n = 0
    for b in content.get("blocks", []):
        t, txt = b["type"], _inline_md(b.get("html", ""))
        pad = "  " * int(b.get("indent") or 0)
        n = n + 1 if t == "numbered" else 0
        if t in ("h1", "h2", "h3"):
            lines.append("#" * (int(t[1]) + 1) + " " + txt)
        elif t == "bullet":
            lines.append(f"{pad}- {txt}")
        elif t == "numbered":
            lines.append(f"{pad}{n}. {txt}")
        elif t == "todo":
            lines.append(f"{pad}- [{'x' if b.get('checked') else ' '}] {txt}")
        elif t == "quote":
            lines.append("> " + txt)
        elif t == "code":
            lines += [f"```{b.get('lang', '')}", txt, "```"]
        elif t == "divider":
            lines.append("---")
        elif t == "callout":
            lines.append(f"> {b.get('emoji', '💡')} {txt}")
        elif t == "image":
            lines.append(f"![{_inline_md(b.get('caption', ''))}]({b.get('src')})")
        elif t == "toggle":
            lines += [f"<details><summary>{txt}</summary>", "", _inline_md(b.get("body", "")),
                      "</details>"]
        else:
            lines.append(txt)
        lines.append("")
    return "\n".join(lines)


@bp.get("/api/apps/docs/pages/<int:pid>/export.md")
@c.member_required()
def export_md(pid):
    _, org, _ = c.ctx()
    page = _page(pid, org["id"])
    if not page:
        abort(404)
    rows = c.q("SELECT cells FROM docs_rows WHERE page_id=? ORDER BY position, id", (pid,))
    name = re.sub(r"[^A-Za-z0-9 _-]", "", page["title"] or "page")[:60] or "page"
    return Response(to_markdown(page, rows), mimetype="text/markdown",
                    headers={"Content-Disposition": f'attachment; filename="{name}.md"'})


def blocks_html(blocks, tok):
    out, list_tag = [], None

    def close_list():
        nonlocal list_tag
        if list_tag:
            out.append(f"</{list_tag}>")
            list_tag = None

    for b in blocks:
        t, inner = b["type"], b.get("html", "")
        style = f' style="margin-left:{int(b.get("indent") or 0) * 24}px"' if b.get("indent") else ""
        if t in ("bullet", "numbered", "todo"):
            want = "ol" if t == "numbered" else "ul"
            if list_tag != want:
                close_list()
                out.append(f'<{want} class="{"todo-list" if t == "todo" else ""}">')
                list_tag = want
            if t == "todo":
                out.append(f'<li{style} class="{"done" if b.get("checked") else ""}">'
                           f'<span class="box">{"✓" if b.get("checked") else ""}</span>{inner}</li>')
            else:
                out.append(f"<li{style}>{inner}</li>")
            continue
        close_list()
        if t in ("h1", "h2", "h3"):
            out.append(f"<{t}{style}>{inner}</{t}>")
        elif t == "quote":
            out.append(f"<blockquote>{inner}</blockquote>")
        elif t == "code":
            out.append(f"<pre><code>{inner}</code></pre>")
        elif t == "divider":
            out.append("<hr>")
        elif t == "callout":
            out.append(f'<div class="callout"><span>{html.escape(b.get("emoji", "💡"))}</span>'
                       f"<div>{inner}</div></div>")
        elif t == "image":
            src = b.get("src", "")
            m = re.match(r"^/api/apps/docs/files/(\d+)$", src)
            if m:
                src = f"/d/{tok}/files/{m.group(1)}"
            out.append(f'<figure><img src="{html.escape(src, quote=True)}" alt="">'
                       f'<figcaption>{b.get("caption", "")}</figcaption></figure>')
        elif t == "toggle":
            out.append(f"<details><summary>{inner}</summary><div>{b.get('body', '')}</div></details>")
        else:
            out.append(f"<p{style}>{inner or '&nbsp;'}</p>")
    close_list()
    return "".join(out)


@bp.get("/d/<tok>")
def shared_page(tok):
    page = c.one("SELECT * FROM docs_pages WHERE share_token=? AND trashed_at IS NULL", (tok,))
    if not page:
        abort(404)
    content = c.jload(page["content"], {})
    body_html, table = "", None
    if page["kind"] == "database":
        fields = content.get("fields", [])
        rows = []
        for r in c.q("SELECT cells FROM docs_rows WHERE page_id=? ORDER BY position, id",
                     (page["id"],)):
            cells = c.jload(r["cells"], {})
            vals = []
            for f in fields:
                v = cells.get(f["id"], "")
                if f["type"] == "select":
                    opt = next((o for o in f.get("options", []) if o["id"] == v), None)
                    vals.append({"select": opt})
                elif f["type"] == "checkbox":
                    vals.append({"text": "✓" if v else ""})
                else:
                    vals.append({"text": "" if v is None else str(v)})
            rows.append(vals)
        table = {"fields": fields, "rows": rows}
    else:
        body_html = blocks_html(content.get("blocks", []), tok)
    org = c.one("SELECT name FROM orgs WHERE id=?", (page["org_id"],))
    fn = saas._ctx.get("site_content")
    context = fn() if fn else {}
    return render_template("apps/doc_share.html", page=page, body_html=body_html, table=table,
                           org_name=org["name"] if org else "", **context)
