"""Scheduling — public booking pages with event types and availability (Cal.diy-style).

Hosts configure a profile (/meet/<slug>), weekly schedules with date overrides
and event types. Visitors pick a slot in their own timezone; the server
re-validates the slot under a lock so double bookings are impossible.
"""
import json
import re
import threading
from datetime import date, datetime, time, timedelta, timezone

from flask import Blueprint, Response, abort, jsonify, redirect, render_template, request

import saas

from . import common as c

bp = Blueprint("suite_scheduling", __name__)
bp.before_request(c.guard)

SCHEMA = """
CREATE TABLE IF NOT EXISTS sched_profiles (
    id INTEGER PRIMARY KEY, org_id INTEGER, user_id INTEGER UNIQUE, slug TEXT UNIQUE,
    display_name TEXT, bio TEXT DEFAULT '', timezone TEXT DEFAULT 'UTC',
    brand_color TEXT DEFAULT '#22d3ee', created_at TEXT);
CREATE TABLE IF NOT EXISTS sched_schedules (
    id INTEGER PRIMARY KEY, org_id INTEGER, user_id INTEGER, name TEXT,
    timezone TEXT DEFAULT 'UTC', weekly TEXT DEFAULT '{}', overrides TEXT DEFAULT '{}',
    is_default INTEGER DEFAULT 0, created_at TEXT);
CREATE TABLE IF NOT EXISTS sched_event_types (
    id INTEGER PRIMARY KEY, org_id INTEGER, user_id INTEGER, schedule_id INTEGER,
    title TEXT, slug TEXT, description TEXT DEFAULT '', duration INTEGER DEFAULT 30,
    location_type TEXT DEFAULT 'jitsi', location_value TEXT DEFAULT '',
    buffer_before INTEGER DEFAULT 0, buffer_after INTEGER DEFAULT 0,
    min_notice INTEGER DEFAULT 120, max_days_ahead INTEGER DEFAULT 60,
    slot_interval INTEGER DEFAULT 0, requires_confirmation INTEGER DEFAULT 0,
    color TEXT DEFAULT '#22d3ee', hidden INTEGER DEFAULT 0, position INTEGER DEFAULT 0,
    created_at TEXT, UNIQUE(user_id, slug));
CREATE TABLE IF NOT EXISTS sched_bookings (
    id INTEGER PRIMARY KEY, org_id INTEGER, event_type_id INTEGER, host_user_id INTEGER,
    uid TEXT UNIQUE, title TEXT, attendee_name TEXT, attendee_email TEXT,
    attendee_tz TEXT DEFAULT 'UTC', notes TEXT DEFAULT '', start_utc TEXT, end_utc TEXT,
    status TEXT DEFAULT 'accepted', cancel_reason TEXT DEFAULT '', location TEXT DEFAULT '',
    rescheduled_from TEXT DEFAULT '', created_at TEXT);
CREATE INDEX IF NOT EXISTS idx_sched_bookings_host ON sched_bookings(host_user_id, start_utc);
"""

RESERVED = {"booking", "api", "admin", "new", "edit", "settings"}
LOCATIONS = ("jitsi", "link", "phone", "in_person", "custom")
DEFAULT_WEEKLY = {str(d): ([["09:00", "17:00"]] if d < 5 else []) for d in range(7)}
_book_lock = threading.Lock()


def summary(org_id, user_id):
    now = c.now_iso()
    row = c.one("SELECT SUM(status IN ('accepted','pending') AND start_utc>=?) AS upcoming, "
                "SUM(status='pending' AND start_utc>=?) AS pending FROM sched_bookings "
                "WHERE org_id=?", (now, now, org_id))
    types = c.one("SELECT COUNT(*) AS n FROM sched_event_types WHERE org_id=?", (org_id,))["n"]
    return {"scheduling": {"upcoming": row["upcoming"] or 0, "pending": row["pending"] or 0,
                           "event_types": types}}


# ── helpers ─────────────────────────────────────────────────────────────────
def _hm(value):
    m = re.match(r"^(\d{1,2}):(\d{2})$", str(value or ""))
    if not m:
        return None
    h, mi = int(m.group(1)), int(m.group(2))
    if h == 24 and mi == 0:
        return (24, 0)
    if 0 <= h < 24 and 0 <= mi < 60:
        return (h, mi)
    return None


def _clean_intervals(items):
    out = []
    for item in (items or [])[:8]:
        if not isinstance(item, (list, tuple)) or len(item) != 2:
            continue
        a, b = _hm(item[0]), _hm(item[1])
        if a and b and a < b:
            out.append([f"{a[0]:02d}:{a[1]:02d}", f"{b[0]:02d}:{b[1]:02d}"])
    return sorted(out)


def _slugify(text, fallback="me"):
    base = re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")[:40]
    return base or fallback


def _profile(user, org):
    prof = c.one("SELECT * FROM sched_profiles WHERE user_id=?", (user["id"],))
    if prof:
        return prof
    base = _slugify(user["name"] or user["email"].split("@")[0])
    if base in RESERVED:
        base += "-1"
    slug, n = base, 1
    while c.one("SELECT id FROM sched_profiles WHERE slug=?", (slug,)):
        n += 1
        slug = f"{base}-{n}"
    c.x("INSERT INTO sched_profiles (org_id,user_id,slug,display_name,timezone,created_at) "
        "VALUES (?,?,?,?,?,?)", (org["id"], user["id"], slug,
                                 user["name"] or user["email"].split("@")[0], "UTC", c.now_iso()))
    sid = c.x("INSERT INTO sched_schedules (org_id,user_id,name,timezone,weekly,overrides,"
              "is_default,created_at) VALUES (?,?,?,?,?,?,1,?)",
              (org["id"], user["id"], "Working hours", "UTC", json.dumps(DEFAULT_WEEKLY), "{}",
               c.now_iso()))
    c.x("INSERT INTO sched_event_types (org_id,user_id,schedule_id,title,slug,description,"
        "duration,location_type,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
        (org["id"], user["id"], sid, "30 minute meeting", "30min",
         "A quick video call.", 30, "jitsi", c.now_iso()))
    return c.one("SELECT * FROM sched_profiles WHERE user_id=?", (user["id"],))


def _schedule_for(ev):
    sched = c.one("SELECT * FROM sched_schedules WHERE id=? AND user_id=?",
                  (ev["schedule_id"], ev["user_id"])) if ev["schedule_id"] else None
    return sched or c.one("SELECT * FROM sched_schedules WHERE user_id=? ORDER BY is_default "
                          "DESC, id LIMIT 1", (ev["user_id"],))


def _parse_utc(value):
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except Exception:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _iso(dt):
    return dt.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def compute_slots(ev, range_start, range_end, ignore_uid=None):
    sched = _schedule_for(ev)
    if not sched:
        return []
    zone = c.tz(sched["timezone"])
    weekly = c.jload(sched["weekly"], {})
    overrides = c.jload(sched["overrides"], {})
    now = c.utcnow()
    duration = timedelta(minutes=int(ev["duration"]))
    step = timedelta(minutes=int(ev["slot_interval"] or ev["duration"]))
    earliest = max(range_start, now + timedelta(minutes=int(ev["min_notice"] or 0)))
    latest = min(range_end, now + timedelta(days=int(ev["max_days_ahead"] or 60)))
    if earliest >= latest:
        return []
    busy = []
    for b in c.q("SELECT start_utc, end_utc, uid FROM sched_bookings WHERE host_user_id=? AND "
                 "status IN ('accepted','pending') AND end_utc>? AND start_utc<?",
                 (ev["user_id"], _iso(earliest - timedelta(days=1)),
                  _iso(latest + timedelta(days=1)))):
        if ignore_uid and b["uid"] == ignore_uid:
            continue
        bs, be = _parse_utc(b["start_utc"]), _parse_utc(b["end_utc"])
        if bs and be:
            busy.append((bs, be))
    before = timedelta(minutes=int(ev["buffer_before"] or 0))
    after = timedelta(minutes=int(ev["buffer_after"] or 0))
    out = []
    day = earliest.astimezone(zone).date() - timedelta(days=1)
    last_day = latest.astimezone(zone).date() + timedelta(days=1)
    while day <= last_day and len(out) < 2000:
        key = day.isoformat()
        intervals = overrides[key] if key in overrides else weekly.get(str(day.weekday()), [])
        for a, b in intervals:
            ha, hb = _hm(a), _hm(b)
            if not ha or not hb:
                continue
            start_local = datetime.combine(day, time(ha[0], ha[1]), tzinfo=zone)
            end_local = (datetime.combine(day + timedelta(days=1), time(0, 0), tzinfo=zone)
                         if hb == (24, 0) else
                         datetime.combine(day, time(hb[0], hb[1]), tzinfo=zone))
            t = start_local
            while t + duration <= end_local:
                su = t.astimezone(timezone.utc)
                eu = su + duration
                if earliest <= su <= latest and not any(
                        su - before < be and eu + after > bs for bs, be in busy):
                    out.append(su)
                t = t + step
        day += timedelta(days=1)
    return sorted(set(out))


def _location_for(ev, org):
    kind = ev["location_type"]
    if kind == "jitsi":
        return f"https://meet.jit.si/{_slugify(org['name'] if org else 'meet')}-{c.token(9)}"
    return ev["location_value"] or ""


def _ics(booking, ev, host):
    def fmt(value):
        return _parse_utc(value).strftime("%Y%m%dT%H%M%SZ")

    def esc(value):
        return (str(value or "").replace("\\", "\\\\").replace(";", "\\;")
                .replace(",", "\\,").replace("\n", "\\n"))
    status = "CANCELLED" if booking["status"] in ("cancelled", "rejected") else "CONFIRMED"
    lines = [
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AI Automation Suite//Scheduling//EN",
        "METHOD:PUBLISH", "BEGIN:VEVENT", f"UID:{booking['uid']}@suite",
        f"DTSTAMP:{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}",
        f"DTSTART:{fmt(booking['start_utc'])}", f"DTEND:{fmt(booking['end_utc'])}",
        f"SUMMARY:{esc(booking['title'])}",
        f"DESCRIPTION:{esc((ev['description'] if ev else '') + chr(10) + (booking['notes'] or ''))}",
        f"LOCATION:{esc(booking['location'])}", f"STATUS:{status}",
        f"ORGANIZER;CN={esc(host['name'] if host else 'Host')}:mailto:{host['email'] if host else ''}",
        f"ATTENDEE;CN={esc(booking['attendee_name'])}:mailto:{booking['attendee_email']}",
        "END:VEVENT", "END:VCALENDAR"]
    return "\r\n".join(lines) + "\r\n"


def _when_text(booking, zone_name):
    zone = c.tz(zone_name)
    start = _parse_utc(booking["start_utc"]).astimezone(zone)
    end = _parse_utc(booking["end_utc"]).astimezone(zone)
    return f"{start.strftime('%A, %d %B %Y, %H:%M')} – {end.strftime('%H:%M')} ({zone_name})"


def _manage_url(booking):
    return f"{request.url_root.rstrip('/')}/meet/booking/{booking['uid']}"


def _email_attendee(booking, subject, intro):
    saas.send_or_queue_email(
        booking["attendee_email"], subject,
        f"Hi {booking['attendee_name']},\n\n{intro}\n\n{booking['title']}\n"
        f"When: {_when_text(booking, booking['attendee_tz'])}\n"
        f"Where: {booking['location'] or 'Details will follow'}\n\n"
        f"Manage, reschedule or cancel: {_manage_url(booking)}\n"
        f"Add to calendar: {_manage_url(booking)}.ics\n")


def _email_host(booking, subject, intro):
    host = c.one("SELECT * FROM users WHERE id=?", (booking["host_user_id"],))
    prof = c.one("SELECT timezone FROM sched_profiles WHERE user_id=?",
                 (booking["host_user_id"],))
    if not host:
        return
    c.notify(host["id"], booking["org_id"], "scheduling", subject,
             f"{booking['attendee_name']} · {_when_text(booking, prof['timezone'] if prof else 'UTC')}",
             "/apps/scheduling#bookings")
    saas.send_or_queue_email(
        host["email"], subject,
        f"{intro}\n\n{booking['title']}\nAttendee: {booking['attendee_name']} "
        f"<{booking['attendee_email']}>\n"
        f"When: {_when_text(booking, prof['timezone'] if prof else 'UTC')}\n"
        f"Notes: {booking['notes'] or '—'}\n\nManage: {request.url_root.rstrip('/')}"
        "/apps/scheduling#bookings\n")


# ═══════════════════════════ host API ═══════════════════════════
@bp.get("/api/apps/scheduling/state")
@c.member_required()
def state():
    user, org, _ = c.ctx()
    prof = _profile(user, org)
    schedules = c.q("SELECT * FROM sched_schedules WHERE user_id=? ORDER BY is_default DESC, id",
                    (user["id"],))
    for sc in schedules:
        sc["weekly"] = c.jload(sc["weekly"], {})
        sc["overrides"] = c.jload(sc["overrides"], {})
    events = c.q("SELECT e.*, (SELECT COUNT(*) FROM sched_bookings b WHERE b.event_type_id=e.id "
                 "AND b.status IN ('accepted','pending') AND b.start_utc>=?) AS upcoming "
                 "FROM sched_event_types e WHERE e.user_id=? ORDER BY e.position, e.id",
                 (c.now_iso(), user["id"]))
    return jsonify({"profile": prof, "schedules": schedules, "event_types": events,
                    "base_url": request.url_root.rstrip("/"),
                    "smtp": bool(__import__("os").environ.get("SMTP_HOST"))})


@bp.put("/api/apps/scheduling/profile")
@c.member_required(write=True)
def update_profile():
    user, org, _ = c.ctx()
    prof = _profile(user, org)
    data = c.body()
    slug = _slugify(c.s(data.get("slug"), 40), prof["slug"])
    if slug in RESERVED:
        return c.err("That link name is reserved.")
    if slug != prof["slug"] and c.one("SELECT id FROM sched_profiles WHERE slug=?", (slug,)):
        return c.err("That link name is already taken.")
    zone = c.s(data.get("timezone"), 64) or prof["timezone"]
    if not c.valid_tz(zone):
        return c.err("Unknown timezone.")
    color = c.s(data.get("brand_color"), 9)
    if not re.match(r"^#[0-9a-fA-F]{6}$", color):
        color = prof["brand_color"]
    c.x("UPDATE sched_profiles SET slug=?, display_name=?, bio=?, timezone=?, brand_color=? "
        "WHERE id=?", (slug, c.s(data.get("display_name"), 80) or prof["display_name"],
                       c.s(data.get("bio"), 600), zone, color, prof["id"]))
    return jsonify({"ok": True, "slug": slug})


def _event_fields(data, user_id):
    title = c.s(data.get("title"), 120)
    if not title:
        return None, "Title is required."
    loc = data.get("location_type") if data.get("location_type") in LOCATIONS else "jitsi"
    loc_value = c.s(data.get("location_value"), 300)
    if loc == "link" and not re.match(r"^https?://", loc_value):
        return None, "Meeting link must start with http(s)://"
    sched_id = c.as_int(data.get("schedule_id"), 0)
    if sched_id and not c.one("SELECT id FROM sched_schedules WHERE id=? AND user_id=?",
                              (sched_id, user_id)):
        return None, "Unknown availability schedule."
    color = c.s(data.get("color"), 9)
    return {
        "title": title, "slug": _slugify(c.s(data.get("slug"), 60) or title, "meeting"),
        "description": c.s(data.get("description"), 2000),
        "duration": c.as_int(data.get("duration"), 30, 5, 720),
        "location_type": loc, "location_value": loc_value,
        "buffer_before": c.as_int(data.get("buffer_before"), 0, 0, 240),
        "buffer_after": c.as_int(data.get("buffer_after"), 0, 0, 240),
        "min_notice": c.as_int(data.get("min_notice"), 120, 0, 60 * 24 * 30),
        "max_days_ahead": c.as_int(data.get("max_days_ahead"), 60, 1, 365),
        "slot_interval": c.as_int(data.get("slot_interval"), 0, 0, 720),
        "requires_confirmation": 1 if data.get("requires_confirmation") else 0,
        "color": color if re.match(r"^#[0-9a-fA-F]{6}$", color) else "#22d3ee",
        "hidden": 1 if data.get("hidden") else 0,
        "schedule_id": sched_id or None,
    }, ""


@bp.post("/api/apps/scheduling/event-types")
@c.member_required(write=True)
def create_event_type():
    user, org, _ = c.ctx()
    _profile(user, org)
    fields, problem = _event_fields(c.body(), user["id"])
    if problem:
        return c.err(problem)
    if c.one("SELECT id FROM sched_event_types WHERE user_id=? AND slug=?",
             (user["id"], fields["slug"])):
        fields["slug"] = f"{fields['slug']}-{c.token(3).lower()}"
    cols = ", ".join(fields)
    eid = c.x(f"INSERT INTO sched_event_types (org_id,user_id,{cols},created_at) VALUES "
              f"(?,?,{','.join('?' * len(fields))},?)",
              (org["id"], user["id"], *fields.values(), c.now_iso()))
    return jsonify({"ok": True, "id": eid}), 201


@bp.put("/api/apps/scheduling/event-types/<int:event_id>")
@c.member_required(write=True)
def update_event_type(event_id):
    user, _, _ = c.ctx()
    if not c.one("SELECT id FROM sched_event_types WHERE id=? AND user_id=?",
                 (event_id, user["id"])):
        abort(404)
    fields, problem = _event_fields(c.body(), user["id"])
    if problem:
        return c.err(problem)
    if c.one("SELECT id FROM sched_event_types WHERE user_id=? AND slug=? AND id!=?",
             (user["id"], fields["slug"], event_id)):
        return c.err("Another event type already uses that URL slug.")
    c.x(f"UPDATE sched_event_types SET {', '.join(k + '=?' for k in fields)} WHERE id=?",
        (*fields.values(), event_id))
    return jsonify({"ok": True})


@bp.delete("/api/apps/scheduling/event-types/<int:event_id>")
@c.member_required(write=True)
def delete_event_type(event_id):
    user, _, _ = c.ctx()
    if not c.one("SELECT id FROM sched_event_types WHERE id=? AND user_id=?",
                 (event_id, user["id"])):
        abort(404)
    if c.one("SELECT COUNT(*) AS n FROM sched_bookings WHERE event_type_id=? AND "
             "status IN ('accepted','pending') AND start_utc>=?", (event_id, c.now_iso()))["n"]:
        return c.err("This event type has upcoming bookings. Hide it or cancel them first.")
    c.x("DELETE FROM sched_event_types WHERE id=?", (event_id,))
    return jsonify({"ok": True})


def _schedule_fields(data, existing=None):
    name = c.s(data.get("name"), 80) or (existing or {}).get("name") or "Schedule"
    zone = c.s(data.get("timezone"), 64) or (existing or {}).get("timezone") or "UTC"
    if not c.valid_tz(zone):
        return None, "Unknown timezone."
    weekly_in = data.get("weekly") if isinstance(data.get("weekly"), dict) else {}
    weekly = {str(d): _clean_intervals(weekly_in.get(str(d))) for d in range(7)}
    overrides = {}
    for key, value in (data.get("overrides") or {}).items() if isinstance(
            data.get("overrides"), dict) else []:
        try:
            date.fromisoformat(key)
        except ValueError:
            continue
        overrides[key] = _clean_intervals(value)
        if len(overrides) >= 200:
            break
    return {"name": name, "timezone": zone, "weekly": json.dumps(weekly),
            "overrides": json.dumps(overrides)}, ""


@bp.post("/api/apps/scheduling/schedules")
@c.member_required(write=True)
def create_schedule():
    user, org, _ = c.ctx()
    fields, problem = _schedule_fields(c.body())
    if problem:
        return c.err(problem)
    sid = c.x("INSERT INTO sched_schedules (org_id,user_id,name,timezone,weekly,overrides,"
              "is_default,created_at) VALUES (?,?,?,?,?,?,0,?)",
              (org["id"], user["id"], fields["name"], fields["timezone"], fields["weekly"],
               fields["overrides"], c.now_iso()))
    return jsonify({"ok": True, "id": sid}), 201


@bp.put("/api/apps/scheduling/schedules/<int:sched_id>")
@c.member_required(write=True)
def update_schedule(sched_id):
    user, _, _ = c.ctx()
    sched = c.one("SELECT * FROM sched_schedules WHERE id=? AND user_id=?", (sched_id, user["id"]))
    if not sched:
        abort(404)
    data = c.body()
    fields, problem = _schedule_fields(data, sched)
    if problem:
        return c.err(problem)
    c.x("UPDATE sched_schedules SET name=?, timezone=?, weekly=?, overrides=? WHERE id=?",
        (fields["name"], fields["timezone"], fields["weekly"], fields["overrides"], sched_id))
    if data.get("is_default"):
        c.x("UPDATE sched_schedules SET is_default=(id=?) WHERE user_id=?", (sched_id, user["id"]))
    return jsonify({"ok": True})


@bp.delete("/api/apps/scheduling/schedules/<int:sched_id>")
@c.member_required(write=True)
def delete_schedule(sched_id):
    user, _, _ = c.ctx()
    sched = c.one("SELECT * FROM sched_schedules WHERE id=? AND user_id=?", (sched_id, user["id"]))
    if not sched:
        abort(404)
    if sched["is_default"]:
        return c.err("The default schedule cannot be deleted.")
    c.x("UPDATE sched_event_types SET schedule_id=NULL WHERE schedule_id=?", (sched_id,))
    c.x("DELETE FROM sched_schedules WHERE id=?", (sched_id,))
    return jsonify({"ok": True})


@bp.get("/api/apps/scheduling/bookings")
@c.member_required()
def host_bookings():
    user, _, _ = c.ctx()
    scope = request.args.get("scope", "upcoming")
    now = c.now_iso()
    where = {
        "upcoming": "status='accepted' AND end_utc>=?",
        "pending": "status='pending' AND end_utc>=?",
        "past": "status IN ('accepted','pending') AND end_utc<?",
        "cancelled": "status IN ('cancelled','rejected') AND ?!=''",
    }.get(scope, "status='accepted' AND end_utc>=?")
    order = "DESC" if scope in ("past", "cancelled") else "ASC"
    rows = c.q(f"SELECT b.*, e.color, e.duration FROM sched_bookings b LEFT JOIN "
               f"sched_event_types e ON e.id=b.event_type_id WHERE b.host_user_id=? AND {where} "
               f"ORDER BY b.start_utc {order} LIMIT 300", (user["id"], now))
    return jsonify({"bookings": rows})


@bp.post("/api/apps/scheduling/bookings/<int:booking_id>/<action>")
@c.member_required(write=True)
def host_booking_action(booking_id, action):
    user, _, _ = c.ctx()
    booking = c.one("SELECT * FROM sched_bookings WHERE id=? AND host_user_id=?",
                    (booking_id, user["id"]))
    if not booking:
        abort(404)
    reason = c.s(c.body().get("reason"), 500)
    if action == "confirm":
        if booking["status"] != "pending":
            return c.err("Only pending bookings can be confirmed.")
        c.x("UPDATE sched_bookings SET status='accepted' WHERE id=?", (booking_id,))
        booking["status"] = "accepted"
        _email_attendee(booking, f"Confirmed: {booking['title']}",
                        "Your booking has been confirmed.")
    elif action in ("reject", "cancel"):
        if booking["status"] in ("cancelled", "rejected"):
            return c.err("Booking is already cancelled.")
        new = "rejected" if action == "reject" else "cancelled"
        c.x("UPDATE sched_bookings SET status=?, cancel_reason=? WHERE id=?",
            (new, reason, booking_id))
        _email_attendee(booking, f"{'Declined' if new == 'rejected' else 'Cancelled'}: "
                                 f"{booking['title']}",
                        f"The host {'declined' if new == 'rejected' else 'cancelled'} this "
                        f"booking.{(' Reason: ' + reason) if reason else ''}")
    else:
        abort(404)
    return jsonify({"ok": True})


# ═══════════════════════════ public booking ═══════════════════════════
def _public_event(slug, event_slug):
    prof = c.one("SELECT * FROM sched_profiles WHERE slug=?", (slug,))
    if not prof:
        return None, None
    ev = c.one("SELECT * FROM sched_event_types WHERE user_id=? AND slug=?",
               (prof["user_id"], event_slug))
    return prof, ev


def _render(template, **extra):
    fn = saas._ctx.get("site_content")
    context = fn() if fn else {}
    context.update(extra)
    return render_template(template, **context)


@bp.get("/meet/<slug>")
def profile_page(slug):
    prof = c.one("SELECT * FROM sched_profiles WHERE slug=?", (slug,))
    if not prof:
        abort(404)
    events = c.q("SELECT * FROM sched_event_types WHERE user_id=? AND hidden=0 "
                 "ORDER BY position, id", (prof["user_id"],))
    return _render("apps/meet_profile.html", prof=prof, events=events)


@bp.get("/meet/<slug>/<event_slug>")
def event_page(slug, event_slug):
    prof, ev = _public_event(slug, event_slug)
    if not ev:
        abort(404)
    return _render("apps/meet_book.html", prof=prof, ev=ev,
                   reschedule=c.s(request.args.get("reschedule"), 60))


@bp.get("/meet/booking/<uid>")
def manage_page(uid):
    if uid.endswith(".ics"):
        return ics_download(uid[:-4])
    booking = c.one("SELECT * FROM sched_bookings WHERE uid=?", (uid,))
    if not booking:
        abort(404)
    ev = c.one("SELECT * FROM sched_event_types WHERE id=?", (booking["event_type_id"],))
    prof = c.one("SELECT * FROM sched_profiles WHERE user_id=?", (booking["host_user_id"],))
    return _render("apps/meet_manage.html", booking=booking, ev=ev, prof=prof)


def ics_download(uid):
    booking = c.one("SELECT * FROM sched_bookings WHERE uid=?", (uid,))
    if not booking:
        abort(404)
    ev = c.one("SELECT * FROM sched_event_types WHERE id=?", (booking["event_type_id"],))
    host = c.one("SELECT name,email FROM users WHERE id=?", (booking["host_user_id"],))
    return Response(_ics(booking, ev, host), mimetype="text/calendar",
                    headers={"Content-Disposition": f'attachment; filename="booking-{uid[:8]}.ics"'})


@bp.get("/api/meet/<slug>/<event_slug>/slots")
def public_slots(slug, event_slug):
    prof, ev = _public_event(slug, event_slug)
    if not ev:
        return c.err("Event not found.", 404)
    start = _parse_utc(request.args.get("start")) or c.utcnow()
    end = _parse_utc(request.args.get("end")) or (start + timedelta(days=31))
    if end - start > timedelta(days=45):
        end = start + timedelta(days=45)
    slots = compute_slots(ev, start, end, ignore_uid=c.s(request.args.get("reschedule"), 60))
    return jsonify({"slots": [_iso(s) for s in slots], "duration": ev["duration"],
                    "host_timezone": (_schedule_for(ev) or {}).get("timezone", "UTC")})


@bp.post("/api/meet/<slug>/<event_slug>/book")
def public_book(slug, event_slug):
    prof, ev = _public_event(slug, event_slug)
    if not ev:
        return c.err("Event not found.", 404)
    if c.rate_limited("meet-book", 12, 3600):
        return c.err("Too many booking attempts. Please try again later.", 429)
    data = c.body()
    name = c.s(data.get("name"), 120)
    email = c.s(data.get("email"), 160).lower()
    attendee_tz = c.s(data.get("timezone"), 64)
    if not c.valid_tz(attendee_tz):
        attendee_tz = "UTC"
    if not name or not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$", email):
        return c.err("Your name and a valid email are required.")
    start = _parse_utc(data.get("start"))
    if not start:
        return c.err("Pick a time slot.")
    resched_uid = c.s(data.get("reschedule_uid"), 60)
    old = None
    if resched_uid:
        old = c.one("SELECT * FROM sched_bookings WHERE uid=? AND event_type_id=? AND "
                    "status IN ('accepted','pending')", (resched_uid, ev["id"]))
        if not old:
            return c.err("The booking to reschedule was not found or is cancelled.")
    org = c.one("SELECT * FROM orgs WHERE id=?", (ev["org_id"],))
    with _book_lock:
        valid = compute_slots(ev, start - timedelta(minutes=1), start + timedelta(minutes=1),
                              ignore_uid=resched_uid or None)
        if start not in valid:
            return c.err("That time is no longer available. Please pick another slot.", 409,
                         "slot_taken")
        end = start + timedelta(minutes=int(ev["duration"]))
        uid = c.token(16)
        status = "pending" if ev["requires_confirmation"] else "accepted"
        title = f"{ev['title']} between {prof['display_name']} and {name}"
        location = (old["location"] if old and ev["location_type"] == "jitsi"
                    else _location_for(ev, org))
        c.x("INSERT INTO sched_bookings (org_id,event_type_id,host_user_id,uid,title,"
            "attendee_name,attendee_email,attendee_tz,notes,start_utc,end_utc,status,location,"
            "rescheduled_from,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (ev["org_id"], ev["id"], ev["user_id"], uid, title, name, email, attendee_tz,
             c.s(data.get("notes"), 2000), _iso(start), _iso(end), status, location,
             resched_uid or "", c.now_iso()))
        if old:
            c.x("UPDATE sched_bookings SET status='cancelled', cancel_reason=? WHERE id=?",
                ("Rescheduled", old["id"]))
    booking = c.one("SELECT * FROM sched_bookings WHERE uid=?", (uid,))
    verb = "Rescheduled" if old else ("New booking request" if status == "pending" else
                                      "New booking")
    _email_host(booking, f"{verb}: {ev['title']} with {name}",
                f"{verb} via your booking page.")
    _email_attendee(booking, f"{'Requested' if status == 'pending' else 'Confirmed'}: {ev['title']}",
                    "Your booking is awaiting confirmation from the host."
                    if status == "pending" else "Your booking is confirmed.")
    return jsonify({"ok": True, "uid": uid, "status": status,
                    "manage_url": f"/meet/booking/{uid}"}), 201


@bp.get("/api/meet/booking/<uid>")
def public_booking(uid):
    booking = c.one("SELECT uid,title,attendee_name,attendee_email,attendee_tz,start_utc,"
                    "end_utc,status,location,notes,cancel_reason,event_type_id,host_user_id "
                    "FROM sched_bookings WHERE uid=?", (uid,))
    if not booking:
        return c.err("Booking not found.", 404)
    return jsonify({"booking": booking})


@bp.post("/api/meet/booking/<uid>/cancel")
def public_cancel(uid):
    booking = c.one("SELECT * FROM sched_bookings WHERE uid=?", (uid,))
    if not booking:
        return c.err("Booking not found.", 404)
    if booking["status"] in ("cancelled", "rejected"):
        return c.err("This booking is already cancelled.")
    if _parse_utc(booking["end_utc"]) < c.utcnow():
        return c.err("Past bookings cannot be cancelled.")
    reason = c.s(c.body().get("reason"), 500)
    c.x("UPDATE sched_bookings SET status='cancelled', cancel_reason=? WHERE id=?",
        (reason or "Cancelled by attendee", booking["id"]))
    _email_host(booking, f"Cancelled: {booking['title']}",
                f"{booking['attendee_name']} cancelled.{(' Reason: ' + reason) if reason else ''}")
    _email_attendee(booking, f"Cancelled: {booking['title']}", "Your booking was cancelled.")
    return jsonify({"ok": True})


@bp.get("/meet")
def meet_root():
    return redirect("/apps/scheduling")
