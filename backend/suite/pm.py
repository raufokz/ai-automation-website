"""Projects — work packages, board, Gantt and time tracking (OpenProject-style).

Tables are prefixed ``pm_`` so they never collide with the agency's own
client-delivery ``projects`` table.
"""
import json
from datetime import date

from flask import Blueprint, abort, jsonify, request

from . import common as c

bp = Blueprint("suite_pm", __name__)
bp.before_request(c.guard)

SCHEMA = """
CREATE TABLE IF NOT EXISTS pm_projects (
    id INTEGER PRIMARY KEY, org_id INTEGER, name TEXT, identifier TEXT,
    description TEXT DEFAULT '', color TEXT DEFAULT '#22d3ee', health TEXT DEFAULT 'not_set',
    archived INTEGER DEFAULT 0, created_by INTEGER, created_at TEXT);
CREATE TABLE IF NOT EXISTS pm_work_packages (
    id INTEGER PRIMARY KEY, org_id INTEGER, project_id INTEGER, parent_id INTEGER,
    type TEXT DEFAULT 'task', subject TEXT, description TEXT DEFAULT '',
    status TEXT DEFAULT 'new', priority TEXT DEFAULT 'normal', assignee_id INTEGER,
    author_id INTEGER, start_date TEXT, due_date TEXT, estimated_hours REAL,
    done_ratio INTEGER DEFAULT 0, position REAL DEFAULT 0, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS pm_activity (
    id INTEGER PRIMARY KEY, org_id INTEGER, wp_id INTEGER, user_id INTEGER,
    kind TEXT DEFAULT 'comment', body TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS pm_time_entries (
    id INTEGER PRIMARY KEY, org_id INTEGER, project_id INTEGER, wp_id INTEGER,
    user_id INTEGER, spent_on TEXT, hours REAL, comment TEXT DEFAULT '', created_at TEXT);
CREATE INDEX IF NOT EXISTS idx_pm_wp_project ON pm_work_packages(project_id, status);
CREATE INDEX IF NOT EXISTS idx_pm_activity_wp ON pm_activity(wp_id, id);
"""

TYPES = ("task", "feature", "bug", "milestone", "epic", "phase")
STATUSES = ("new", "in_progress", "in_review", "on_hold", "done", "closed", "rejected")
CLOSED = ("done", "closed", "rejected")
PRIORITIES = ("low", "normal", "high", "immediate")
HEALTH = ("not_set", "on_track", "at_risk", "off_track")


def summary(org_id, user_id):
    row = c.one("SELECT COUNT(*) AS open, SUM(assignee_id=?) AS mine, "
                "SUM(due_date IS NOT NULL AND due_date<?) AS overdue FROM pm_work_packages "
                "WHERE org_id=? AND status NOT IN ('done','closed','rejected')",
                (user_id, date.today().isoformat(), org_id))
    projects = c.one("SELECT COUNT(*) AS n FROM pm_projects WHERE org_id=? AND archived=0",
                     (org_id,))["n"]
    return {"projects": {"projects": projects, "open": row["open"] or 0,
                         "mine": row["mine"] or 0, "overdue": row["overdue"] or 0}}


def _date(value):
    value = c.s(value, 10)
    if not value:
        return None
    try:
        return date.fromisoformat(value).isoformat()
    except ValueError:
        return None


def _project(pid, org_id):
    return c.one("SELECT * FROM pm_projects WHERE id=? AND org_id=?", (pid, org_id))


def _wp(wid, org_id):
    return c.one("SELECT * FROM pm_work_packages WHERE id=? AND org_id=?", (wid, org_id))


def _log(org_id, wid, user_id, kind, text):
    c.x("INSERT INTO pm_activity (org_id,wp_id,user_id,kind,body,created_at) VALUES (?,?,?,?,?,?)",
        (org_id, wid, user_id, kind, text[:4000], c.now_iso()))


def _descendants(wid):
    out, frontier = [], [wid]
    while frontier:
        rows = c.q(f"SELECT id FROM pm_work_packages WHERE parent_id IN "
                   f"({','.join('?' * len(frontier))})", frontier)
        frontier = [r["id"] for r in rows if r["id"] not in out]
        out += frontier
    return out


# ── projects ────────────────────────────────────────────────────────────────
@bp.get("/api/apps/projects/projects")
@c.member_required()
def list_projects():
    _, org, _ = c.ctx()
    today = date.today().isoformat()
    rows = c.q("SELECT p.*, "
               "(SELECT COUNT(*) FROM pm_work_packages w WHERE w.project_id=p.id) AS total, "
               "(SELECT COUNT(*) FROM pm_work_packages w WHERE w.project_id=p.id AND "
               " w.status NOT IN ('done','closed','rejected')) AS open, "
               "(SELECT COUNT(*) FROM pm_work_packages w WHERE w.project_id=p.id AND "
               " w.status NOT IN ('done','closed','rejected') AND w.due_date<?) AS overdue, "
               "(SELECT COALESCE(SUM(hours),0) FROM pm_time_entries t WHERE t.project_id=p.id) "
               " AS hours FROM pm_projects p WHERE p.org_id=? ORDER BY p.archived, p.name",
               (today, org["id"]))
    return jsonify({"projects": rows, "members": c.org_members(org["id"]),
                    "types": TYPES, "statuses": STATUSES, "priorities": PRIORITIES})


def _project_fields(data, existing=None):
    name = c.s(data.get("name"), 120) or (existing or {}).get("name")
    if not name:
        return None, "Project name is required."
    color = c.s(data.get("color"), 9) or (existing or {}).get("color") or "#22d3ee"
    ident = "".join(ch for ch in (c.s(data.get("identifier"), 16) or name).upper()
                    if ch.isalnum())[:8] or "PRJ"
    health = data.get("health") if data.get("health") in HEALTH else \
        (existing or {}).get("health", "not_set")
    return {"name": name, "identifier": ident, "color": color,
            "description": c.s(data.get("description"), 4000) if "description" in data
            else (existing or {}).get("description", ""), "health": health,
            "archived": 1 if data.get("archived", (existing or {}).get("archived")) else 0}, ""


@bp.post("/api/apps/projects/projects")
@c.member_required(write=True)
def create_project():
    user, org, _ = c.ctx()
    fields, problem = _project_fields(c.body())
    if problem:
        return c.err(problem)
    pid = c.x("INSERT INTO pm_projects (org_id,name,identifier,description,color,health,archived,"
              "created_by,created_at) VALUES (?,?,?,?,?,?,0,?,?)",
              (org["id"], fields["name"], fields["identifier"], fields["description"],
               fields["color"], fields["health"], user["id"], c.now_iso()))
    return jsonify({"ok": True, "id": pid}), 201


@bp.put("/api/apps/projects/projects/<int:pid>")
@c.member_required(write=True)
def update_project(pid):
    _, org, _ = c.ctx()
    proj = _project(pid, org["id"])
    if not proj:
        abort(404)
    fields, problem = _project_fields(c.body(), proj)
    if problem:
        return c.err(problem)
    c.x("UPDATE pm_projects SET name=?, identifier=?, description=?, color=?, health=?, "
        "archived=? WHERE id=?", (fields["name"], fields["identifier"], fields["description"],
                                  fields["color"], fields["health"], fields["archived"], pid))
    return jsonify({"ok": True})


@bp.delete("/api/apps/projects/projects/<int:pid>")
@c.member_required(manage=True)
def delete_project(pid):
    user, org, _ = c.ctx()
    if not _project(pid, org["id"]):
        abort(404)
    c.x("DELETE FROM pm_activity WHERE wp_id IN (SELECT id FROM pm_work_packages WHERE "
        "project_id=?)", (pid,))
    c.x("DELETE FROM pm_time_entries WHERE project_id=?", (pid,))
    c.x("DELETE FROM pm_work_packages WHERE project_id=?", (pid,))
    c.x("DELETE FROM pm_projects WHERE id=?", (pid,))
    c.audit("user", user["id"], "pm.project.delete", "pm_project", pid)
    return jsonify({"ok": True})


@bp.get("/api/apps/projects/projects/<int:pid>/overview")
@c.member_required()
def project_overview(pid):
    _, org, _ = c.ctx()
    proj = _project(pid, org["id"])
    if not proj:
        abort(404)
    by_status = c.q("SELECT status, COUNT(*) AS n FROM pm_work_packages WHERE project_id=? "
                    "GROUP BY status", (pid,))
    by_type = c.q("SELECT type, COUNT(*) AS n FROM pm_work_packages WHERE project_id=? "
                  "GROUP BY type", (pid,))
    by_assignee = c.q("SELECT COALESCE(u.name,u.email,'Unassigned') AS name, COUNT(*) AS n "
                      "FROM pm_work_packages w LEFT JOIN users u ON u.id=w.assignee_id "
                      "WHERE w.project_id=? AND w.status NOT IN ('done','closed','rejected') "
                      "GROUP BY w.assignee_id ORDER BY n DESC", (pid,))
    progress = c.one("SELECT AVG(CASE WHEN status IN ('done','closed') THEN 100 ELSE done_ratio "
                     "END) AS pct, SUM(estimated_hours) AS est FROM pm_work_packages WHERE "
                     "project_id=? AND status!='rejected'", (pid,))
    spent = c.one("SELECT COALESCE(SUM(hours),0) AS h FROM pm_time_entries WHERE project_id=?",
                  (pid,))["h"]
    upcoming = c.q("SELECT id,subject,type,due_date,status FROM pm_work_packages WHERE "
                   "project_id=? AND due_date IS NOT NULL AND status NOT IN "
                   "('done','closed','rejected') ORDER BY due_date LIMIT 8", (pid,))
    activity = c.q("SELECT a.*, w.subject, u.name AS user_name FROM pm_activity a JOIN "
                   "pm_work_packages w ON w.id=a.wp_id LEFT JOIN users u ON u.id=a.user_id "
                   "WHERE w.project_id=? ORDER BY a.id DESC LIMIT 12", (pid,))
    return jsonify({"project": proj, "by_status": by_status, "by_type": by_type,
                    "by_assignee": by_assignee, "progress": round(progress["pct"] or 0),
                    "estimated": progress["est"] or 0, "spent": spent,
                    "upcoming": upcoming, "activity": activity})


# ── work packages ───────────────────────────────────────────────────────────
@bp.get("/api/apps/projects/projects/<int:pid>/work-packages")
@c.member_required()
def list_wps(pid):
    _, org, _ = c.ctx()
    if not _project(pid, org["id"]):
        abort(404)
    sql = ("SELECT w.*, u.name AS assignee_name, u.email AS assignee_email, "
           "(SELECT COALESCE(SUM(hours),0) FROM pm_time_entries t WHERE t.wp_id=w.id) AS spent, "
           "(SELECT COUNT(*) FROM pm_activity a WHERE a.wp_id=w.id AND a.kind='comment') AS comments "
           "FROM pm_work_packages w LEFT JOIN users u ON u.id=w.assignee_id WHERE w.project_id=?")
    args = [pid]
    if request.args.get("closed") != "1":
        sql += " AND w.status NOT IN ('closed','rejected')"
    for key in ("status", "type", "priority"):
        if request.args.get(key):
            sql += f" AND w.{key}=?"
            args.append(request.args[key])
    if request.args.get("assignee"):
        if request.args["assignee"] == "none":
            sql += " AND w.assignee_id IS NULL"
        else:
            sql += " AND w.assignee_id=?"
            args.append(c.as_int(request.args["assignee"]))
    term = c.s(request.args.get("q"), 100)
    if term:
        sql += " AND (w.subject LIKE ? OR w.description LIKE ? OR CAST(w.id AS TEXT)=?)"
        args += [f"%{term}%", f"%{term}%", term.lstrip("#")]
    sql += " ORDER BY w.position, w.id LIMIT 2000"
    return jsonify({"work_packages": c.q(sql, args)})


def _wp_fields(data, org_id, project_id, existing=None):
    out = {}
    if "subject" in data or not existing:
        subject = c.s(data.get("subject"), 255)
        if not subject:
            return None, "Subject is required."
        out["subject"] = subject
    if "description" in data:
        out["description"] = c.s(data.get("description"), 20000)
    for key, allowed in (("type", TYPES), ("status", STATUSES), ("priority", PRIORITIES)):
        if key in data and data[key] in allowed:
            out[key] = data[key]
    if "assignee_id" in data:
        aid = data.get("assignee_id")
        if aid in (None, "", 0, "0"):
            out["assignee_id"] = None
        else:
            aid = c.as_int(aid)
            if not c.is_member(org_id, aid):
                return None, "Assignee must be a workspace member."
            out["assignee_id"] = aid
    for key in ("start_date", "due_date"):
        if key in data:
            out[key] = _date(data.get(key))
    start = out.get("start_date", (existing or {}).get("start_date"))
    due = out.get("due_date", (existing or {}).get("due_date"))
    if start and due and due < start:
        return None, "Finish date cannot be before the start date."
    if "estimated_hours" in data:
        val = data.get("estimated_hours")
        out["estimated_hours"] = None if val in (None, "") else c.as_float(val, 0, 0, 100000)
    if "done_ratio" in data:
        out["done_ratio"] = c.as_int(data.get("done_ratio"), 0, 0, 100)
    if out.get("status") in ("done", "closed"):
        out["done_ratio"] = 100
    if "parent_id" in data:
        parent = data.get("parent_id")
        if parent in (None, "", 0, "0"):
            out["parent_id"] = None
        else:
            parent = c.as_int(parent)
            prow = c.one("SELECT id FROM pm_work_packages WHERE id=? AND project_id=?",
                         (parent, project_id))
            if not prow:
                return None, "Parent must be a work package in the same project."
            if existing and (parent == existing["id"] or parent in _descendants(existing["id"])):
                return None, "A work package cannot be its own ancestor."
            out["parent_id"] = parent
    return out, ""


@bp.post("/api/apps/projects/projects/<int:pid>/work-packages")
@c.member_required(write=True)
def create_wp(pid):
    user, org, _ = c.ctx()
    if not _project(pid, org["id"]):
        abort(404)
    fields, problem = _wp_fields(c.body(), org["id"], pid)
    if problem:
        return c.err(problem)
    pos = c.one("SELECT COALESCE(MAX(position),0)+1 AS p FROM pm_work_packages WHERE project_id=?",
                (pid,))["p"]
    fields.setdefault("type", "task")
    fields.setdefault("status", "new")
    fields.setdefault("priority", "normal")
    cols = list(fields)
    wid = c.x(f"INSERT INTO pm_work_packages (org_id,project_id,author_id,position,created_at,"
              f"updated_at,{','.join(cols)}) VALUES (?,?,?,?,?,?,{','.join('?' * len(cols))})",
              (org["id"], pid, user["id"], pos, c.now_iso(), c.now_iso(),
               *[fields[k] for k in cols]))
    _log(org["id"], wid, user["id"], "change", "Created")
    if fields.get("assignee_id") and fields["assignee_id"] != user["id"]:
        c.notify(fields["assignee_id"], org["id"], "projects", "Work package assigned to you",
                 fields["subject"], f"/apps/projects#wp{wid}")
    return jsonify({"ok": True, "id": wid}), 201


@bp.get("/api/apps/projects/work-packages/<int:wid>")
@c.member_required()
def get_wp(wid):
    _, org, _ = c.ctx()
    wp = _wp(wid, org["id"])
    if not wp:
        abort(404)
    activity = c.q("SELECT a.*, u.name AS user_name, u.email AS user_email FROM pm_activity a "
                   "LEFT JOIN users u ON u.id=a.user_id WHERE a.wp_id=? ORDER BY a.id", (wid,))
    time_entries = c.q("SELECT t.*, u.name AS user_name FROM pm_time_entries t LEFT JOIN users u "
                       "ON u.id=t.user_id WHERE t.wp_id=? ORDER BY t.spent_on DESC, t.id DESC",
                       (wid,))
    children = c.q("SELECT id,subject,status,type FROM pm_work_packages WHERE parent_id=? "
                   "ORDER BY position", (wid,))
    parent = c.one("SELECT id,subject FROM pm_work_packages WHERE id=?", (wp["parent_id"],)) \
        if wp["parent_id"] else None
    return jsonify({"work_package": wp, "activity": activity, "time_entries": time_entries,
                    "children": children, "parent": parent})


LABELS = {"subject": "Subject", "type": "Type", "status": "Status", "priority": "Priority",
          "assignee_id": "Assignee", "start_date": "Start date", "due_date": "Finish date",
          "estimated_hours": "Estimate", "done_ratio": "Progress", "parent_id": "Parent",
          "description": "Description"}


@bp.patch("/api/apps/projects/work-packages/<int:wid>")
@c.member_required(write=True)
def update_wp(wid):
    user, org, _ = c.ctx()
    wp = _wp(wid, org["id"])
    if not wp:
        abort(404)
    fields, problem = _wp_fields(c.body(), org["id"], wp["project_id"], wp)
    if problem:
        return c.err(problem)
    changes = {k: v for k, v in fields.items() if wp.get(k) != v}
    if not changes:
        return jsonify({"ok": True, "work_package": wp})
    c.x(f"UPDATE pm_work_packages SET {', '.join(k + '=?' for k in changes)}, updated_at=? "
        "WHERE id=?", (*changes.values(), c.now_iso(), wid))
    for key, value in changes.items():
        if key == "description":
            _log(org["id"], wid, user["id"], "change", "Description updated")
            continue
        old = wp.get(key)
        if key == "assignee_id":
            names = {m["id"]: (m["name"] or m["email"]) for m in c.org_members(org["id"])}
            old, value = names.get(old, "—"), names.get(value, "—")
            if changes["assignee_id"] and changes["assignee_id"] != user["id"]:
                c.notify(changes["assignee_id"], org["id"], "projects",
                         "Work package assigned to you", wp["subject"], f"/apps/projects#wp{wid}")
        _log(org["id"], wid, user["id"], "change",
             f"{LABELS.get(key, key)} changed from {old if old not in (None, '') else '—'} "
             f"to {value if value not in (None, '') else '—'}")
    return jsonify({"ok": True, "work_package": _wp(wid, org["id"])})


@bp.delete("/api/apps/projects/work-packages/<int:wid>")
@c.member_required(write=True)
def delete_wp(wid):
    user, org, _ = c.ctx()
    if not _wp(wid, org["id"]):
        abort(404)
    ids = [wid] + _descendants(wid)
    marks = ",".join("?" * len(ids))
    c.x(f"DELETE FROM pm_activity WHERE wp_id IN ({marks})", ids)
    c.x(f"UPDATE pm_time_entries SET wp_id=NULL WHERE wp_id IN ({marks})", ids)
    c.x(f"DELETE FROM pm_work_packages WHERE id IN ({marks})", ids)
    c.audit("user", user["id"], "pm.wp.delete", "pm_work_package", wid, f"{len(ids)} item(s)")
    return jsonify({"ok": True, "deleted": len(ids)})


@bp.post("/api/apps/projects/projects/<int:pid>/board")
@c.member_required(write=True)
def board_move(pid):
    """Drag & drop on the board: set the column's status and order."""
    user, org, _ = c.ctx()
    if not _project(pid, org["id"]):
        abort(404)
    data = c.body()
    status = data.get("status")
    ids = [c.as_int(i) for i in (data.get("ids") or [])][:500]
    if status not in STATUSES:
        return c.err("Unknown status.")
    for pos, wid in enumerate(ids):
        wp = c.one("SELECT id,status FROM pm_work_packages WHERE id=? AND project_id=?",
                   (wid, pid))
        if not wp:
            continue
        if wp["status"] != status:
            c.x("UPDATE pm_work_packages SET status=?, position=?, updated_at=?, done_ratio="
                "CASE WHEN ? IN ('done','closed') THEN 100 ELSE done_ratio END WHERE id=?",
                (status, pos, c.now_iso(), status, wid))
            _log(org["id"], wid, user["id"], "change",
                 f"Status changed from {wp['status']} to {status}")
        else:
            c.x("UPDATE pm_work_packages SET position=? WHERE id=?", (pos, wid))
    return jsonify({"ok": True})


@bp.post("/api/apps/projects/work-packages/<int:wid>/comments")
@c.member_required(write=True)
def comment_wp(wid):
    user, org, _ = c.ctx()
    wp = _wp(wid, org["id"])
    if not wp:
        abort(404)
    text = c.s(c.body().get("body"), 8000)
    if not text:
        return c.err("Comment is empty.")
    _log(org["id"], wid, user["id"], "comment", text)
    for uid in {wp["assignee_id"], wp["author_id"]} - {None, user["id"]}:
        c.notify(uid, org["id"], "projects", f"New comment on #{wid}", text[:180],
                 f"/apps/projects#wp{wid}")
    return jsonify({"ok": True}), 201


# ── time tracking ───────────────────────────────────────────────────────────
@bp.post("/api/apps/projects/work-packages/<int:wid>/time")
@c.member_required(write=True)
def log_time(wid):
    user, org, _ = c.ctx()
    wp = _wp(wid, org["id"])
    if not wp:
        abort(404)
    data = c.body()
    hours = c.as_float(data.get("hours"), 0, 0, 24)
    if hours <= 0:
        return c.err("Hours must be between 0 and 24.")
    spent_on = _date(data.get("spent_on")) or date.today().isoformat()
    tid = c.x("INSERT INTO pm_time_entries (org_id,project_id,wp_id,user_id,spent_on,hours,"
              "comment,created_at) VALUES (?,?,?,?,?,?,?,?)",
              (org["id"], wp["project_id"], wid, user["id"], spent_on, round(hours, 2),
               c.s(data.get("comment"), 500), c.now_iso()))
    _log(org["id"], wid, user["id"], "change", f"Logged {round(hours, 2)} h on {spent_on}")
    return jsonify({"ok": True, "id": tid}), 201


@bp.delete("/api/apps/projects/time/<int:tid>")
@c.member_required(write=True)
def delete_time(tid):
    user, org, role = c.ctx()
    entry = c.one("SELECT * FROM pm_time_entries WHERE id=? AND org_id=?", (tid, org["id"]))
    if not entry:
        abort(404)
    if entry["user_id"] != user["id"] and role not in c.MANAGE_ROLES:
        return c.err("You can only delete your own time entries.", 403)
    c.x("DELETE FROM pm_time_entries WHERE id=?", (tid,))
    return jsonify({"ok": True})


@bp.get("/api/apps/projects/projects/<int:pid>/time")
@c.member_required()
def project_time(pid):
    _, org, _ = c.ctx()
    if not _project(pid, org["id"]):
        abort(404)
    entries = c.q("SELECT t.*, u.name AS user_name, u.email AS user_email, w.subject "
                  "FROM pm_time_entries t LEFT JOIN users u ON u.id=t.user_id LEFT JOIN "
                  "pm_work_packages w ON w.id=t.wp_id WHERE t.project_id=? "
                  "ORDER BY t.spent_on DESC, t.id DESC LIMIT 1000", (pid,))
    by_user = c.q("SELECT COALESCE(u.name,u.email) AS name, SUM(t.hours) AS hours FROM "
                  "pm_time_entries t LEFT JOIN users u ON u.id=t.user_id WHERE t.project_id=? "
                  "GROUP BY t.user_id ORDER BY hours DESC", (pid,))
    return jsonify({"entries": entries, "by_user": by_user,
                    "total": round(sum(e["hours"] or 0 for e in entries), 2)})


@bp.get("/api/apps/projects/projects/<int:pid>/export.csv")
@c.member_required()
def export_csv(pid):
    import csv
    import io
    from flask import Response
    _, org, _ = c.ctx()
    proj = _project(pid, org["id"])
    if not proj:
        abort(404)
    rows = c.q("SELECT w.id, w.type, w.subject, w.status, w.priority, u.name AS assignee, "
               "w.start_date, w.due_date, w.estimated_hours, w.done_ratio, w.parent_id "
               "FROM pm_work_packages w LEFT JOIN users u ON u.id=w.assignee_id "
               "WHERE w.project_id=? ORDER BY w.id", (pid,))
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["ID", "Type", "Subject", "Status", "Priority", "Assignee", "Start",
                     "Finish", "Estimate (h)", "Progress %", "Parent"])
    for r in rows:
        writer.writerow([r["id"], r["type"], r["subject"], r["status"], r["priority"],
                         r["assignee"] or "", r["start_date"] or "", r["due_date"] or "",
                         r["estimated_hours"] or "", r["done_ratio"], r["parent_id"] or ""])
    name = "".join(ch for ch in proj["name"] if ch.isalnum() or ch in "-_ ")[:40] or "project"
    return Response(buf.getvalue(), mimetype="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="{name}.csv"'})
