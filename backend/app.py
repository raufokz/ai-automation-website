#!/usr/bin/env python3
"""
AI Automation Services — full-stack platform.

Flask + SQLite backend serving:
  - the public marketing site (content rendered from the DB)
  - a password-protected admin dashboard (/admin)
  - a program-controlled agent engine (AI plans, code validates + executes)
  - WhatsApp Cloud API webhook + console (multi-workspace, quotas, flows)
  - a durable job queue with retries, confidence-gated human review, audit logs

Run:  pip install flask && python3 backend/app.py
"""
import os
import re
import io
import csv
import json
import time
import hmac
import socket
import hashlib
import secrets
import sqlite3
import smtplib
import ipaddress
import threading
import urllib.request
from datetime import datetime, timezone, timedelta
from email.message import EmailMessage
from functools import wraps
from urllib.parse import urlparse

from flask import (Flask, request, jsonify, session, send_from_directory, abort,
                   render_template, redirect, has_request_context, Response)
from werkzeug.exceptions import HTTPException

import llm
import skills
import engine
import saas
import suite

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.environ.get("DATABASE", os.path.join(ROOT, "data.db"))
ADMIN_EMAIL = os.environ.get("ADMIN_EMAIL", "admin@ai-automation-service.io")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "Admin@1234")  # change via env
SECRET_FILE = os.path.join(ROOT, ".secret_key")


def get_secret():
    if os.environ.get("SECRET_KEY"):
        return os.environ["SECRET_KEY"]
    if os.path.exists(SECRET_FILE):
        return open(SECRET_FILE, encoding="utf-8").read().strip()
    key = secrets.token_hex(32)
    with open(SECRET_FILE, "w", encoding="utf-8") as fh:
        fh.write(key)
    try:
        os.chmod(SECRET_FILE, 0o600)
    except OSError:
        pass
    return key


app = Flask(__name__, static_folder=None)
app.secret_key = get_secret()
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.environ.get("COOKIE_SECURE") == "1",
    PERMANENT_SESSION_LIFETIME=timedelta(hours=12),
    MAX_CONTENT_LENGTH=2 * 1024 * 1024,
)


def client_ip():
    """Caller address for rate limiting. X-Forwarded-For is client-controlled, so
    it is only believed when a reverse proxy is declared with TRUST_PROXY=1."""
    if os.environ.get("TRUST_PROXY") == "1":
        forwarded = request.headers.get("X-Forwarded-For", "").split(",")[-1].strip()
        if forwarded:
            return forwarded
    return request.remote_addr or "unknown"


def public_base_url():
    """Origin used for links inside emails. The Host header is only trusted for
    local development; set PUBLIC_URL on a real deployment."""
    base = os.environ.get("PUBLIC_URL", "").strip().rstrip("/")
    if base:
        return base
    if has_request_context() and request.host.split(":")[0] in ("localhost", "127.0.0.1"):
        return request.url_root.rstrip("/")
    return f"http://localhost:{os.environ.get('PORT', '8000')}"


def absolute_links(body):
    return re.sub(r"(?<![\w./:-])(?=/(?:login|reset-password|accept-invite|portal)\b)",
                  lambda _: public_base_url(), body)


@app.errorhandler(Exception)
def api_errors(exc):
    """API callers always get JSON, never an HTML crash page."""
    if isinstance(exc, HTTPException):
        return exc
    if not request.path.startswith("/api/"):
        app.logger.exception("Unhandled error on %s", request.path)
        return "Something went wrong.", 500
    if request.is_json:
        body = request.get_json(silent=True)
        if body is not None and not isinstance(body, dict):
            return jsonify({"error": "The request body must be a JSON object."}), 400
    app.logger.exception("Unhandled error on %s %s", request.method, request.path)
    return jsonify({"error": "Something went wrong. Check the values you sent and try again."}), 500


# ═══════════════════════════ DB helpers ═══════════════════════════
def db():
    conn = sqlite3.connect(DB_PATH, timeout=20)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 20000")
    return conn


def q(sql, args=()):
    conn = db()
    try:
        return [dict(r) for r in conn.execute(sql, args).fetchall()]
    finally:
        conn.close()


def one(sql, args=()):
    rows = q(sql, args)
    return rows[0] if rows else None


def x(sql, args=()):
    conn = db()
    try:
        cur = conn.execute(sql, args)
        conn.commit()
        return cur.lastrowid
    finally:
        conn.close()


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def log_activity(message, lead_id=None):
    try:
        x("INSERT INTO activity (ts, message, lead_id) VALUES (?,?,?)",
          (now_iso(), message, lead_id))
    except Exception:
        pass


def log_automation(kind, detail, status="ok"):
    try:
        x("INSERT INTO automation_log (ts, kind, detail, status) VALUES (?,?,?,?)",
          (now_iso(), kind, detail[:4000], status))
    except Exception:
        pass


def setting(key, default=""):
    row = one("SELECT value FROM settings WHERE key=?", (key,))
    return row["value"] if row else default


def set_setting(key, value):
    x("INSERT INTO settings (key, value) VALUES (?,?) "
      "ON CONFLICT(key) DO UPDATE SET value=excluded.value", (key, value))


def confidence_threshold():
    try:
        return float(setting("confidence_threshold", "0.75"))
    except (TypeError, ValueError):
        return 0.75


# ═══════════════════════════ Schema ═══════════════════════════
SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS admins (id INTEGER PRIMARY KEY, email TEXT UNIQUE,
    password_hash TEXT, salt TEXT);
CREATE TABLE IF NOT EXISTS services (id INTEGER PRIMARY KEY, icon TEXT, title TEXT,
    blurb TEXT, price TEXT, price_sub TEXT, sort INTEGER DEFAULT 0, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS plans (id INTEGER PRIMARY KEY, name TEXT, tagline TEXT,
    price TEXT, price_suffix TEXT, features TEXT, featured INTEGER DEFAULT 0,
    cta TEXT, sort INTEGER DEFAULT 0, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS faqs (id INTEGER PRIMARY KEY, question TEXT, answer TEXT,
    sort INTEGER DEFAULT 0, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS case_studies (id INTEGER PRIMARY KEY, metric TEXT,
    metric_label TEXT, quote TEXT, name TEXT, role TEXT, avatar TEXT,
    verified INTEGER DEFAULT 0, sort INTEGER DEFAULT 0, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS leads (id INTEGER PRIMARY KEY, name TEXT, email TEXT,
    company TEXT, team TEXT, bottleneck TEXT, status TEXT DEFAULT 'new',
    notes TEXT DEFAULT '', value REAL DEFAULT 0, source TEXT DEFAULT 'website',
    created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS activity (id INTEGER PRIMARY KEY, ts TEXT, message TEXT,
    lead_id INTEGER);
CREATE TABLE IF NOT EXISTS email_queue (id INTEGER PRIMARY KEY, ts TEXT, to_email TEXT,
    subject TEXT, body TEXT, status TEXT, error TEXT);
CREATE TABLE IF NOT EXISTS automation_log (id INTEGER PRIMARY KEY, ts TEXT, kind TEXT,
    detail TEXT, status TEXT);

-- multi-tenant WhatsApp console
CREATE TABLE IF NOT EXISTS workspaces (id INTEGER PRIMARY KEY, name TEXT,
    owner_email TEXT, plan TEXT DEFAULT 'free', message_quota INTEGER DEFAULT 500,
    messages_used INTEGER DEFAULT 0, active INTEGER DEFAULT 1, created_at TEXT);
CREATE TABLE IF NOT EXISTS wa_contacts (id INTEGER PRIMARY KEY, workspace_id INTEGER,
    phone TEXT, name TEXT, tags TEXT DEFAULT '[]', last_seen TEXT, created_at TEXT,
    UNIQUE(workspace_id, phone));
CREATE TABLE IF NOT EXISTS wa_messages (id INTEGER PRIMARY KEY, ts TEXT,
    workspace_id INTEGER, contact_id INTEGER, direction TEXT, body TEXT,
    status TEXT, confidence REAL DEFAULT 1.0, needs_review INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS flows (id INTEGER PRIMARY KEY, workspace_id INTEGER,
    name TEXT, nodes TEXT, active INTEGER DEFAULT 1, created_at TEXT);

-- agent engine
CREATE TABLE IF NOT EXISTS skills (id INTEGER PRIMARY KEY, name TEXT UNIQUE,
    description TEXT, payload_schema TEXT, requires_ai INTEGER DEFAULT 0,
    active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS workflows (id INTEGER PRIMARY KEY, name TEXT,
    template_key TEXT UNIQUE, steps TEXT, status TEXT DEFAULT 'inactive',
    created_at TEXT);
CREATE TABLE IF NOT EXISTS jobs (id INTEGER PRIMARY KEY, ts TEXT, kind TEXT,
    payload TEXT, status TEXT DEFAULT 'pending', attempts INTEGER DEFAULT 0,
    next_retry_at TEXT, error TEXT);
CREATE TABLE IF NOT EXISTS reviews (id INTEGER PRIMARY KEY, ts TEXT, kind TEXT,
    ref_id INTEGER, confidence REAL, payload TEXT,
    status TEXT DEFAULT 'pending', decided_by TEXT);

CREATE INDEX IF NOT EXISTS idx_messages_ws ON wa_messages(workspace_id, id);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status, next_retry_at);
CREATE INDEX IF NOT EXISTS idx_reviews_status ON reviews(status);
"""

DEFAULT_SETTINGS = {
    "site_title": "AI Automation Services",
    "hero_proof": "Confidence-gated AI · human review by design",
    "hero_line1": "Automate WhatsApp.",
    "hero_highlight": "Multiply revenue.",
    "hero_sub": ("We audit your operations, ship a WhatsApp AI agent and a "
                 "program-controlled automation in 14 days, then maintain it. "
                 "Every AI answer is confidence-gated — low-confidence replies go "
                 "to a human, never auto-sent."),
    "stat_hours": "14 days", "stat_hours_label": "target audit-to-pilot",
    "stat_roi": "Human review", "stat_roi_label": "for low-confidence output",
    "stat_days": "6 systems", "stat_days_label": "fixed-scope service lines",
    "trust_logos": ("WhatsApp Cloud API,OpenAI-compatible LLMs,Stripe,"
                    "SMTP / Resend,Google OAuth"),
    "section_kicker": "What we build",
    "section_title": "Six automation systems, fixed scopes, fixed prices.",
    "cta_title": "Get your free Automation Audit",
    "cta_sub": ("45 minutes. We map 5–8 automation opportunities, quantify hours "
                "saved, and hand you the ranked list — yours to keep, whether or "
                "not you work with us."),
    "contact_email": "hello@ai-automation-service.io",
    "contact_phone": "+1 (800) 555-0134",
    "booking_note": ("45 minutes with an automation architect. You get a ranked "
                     "opportunity list whether or not you engage us."),
    "booking_start": "09:00",
    "booking_end": "17:00",
    "booking_slot_minutes": "30",
    "booking_weekdays": "1,2,3,4,5",
    "automation_webhook": "",
    "auto_ack": "1",
    "whatsapp_verify_token": "ai-automation-verify-token",
    "whatsapp_phone_number_id": "",
    "whatsapp_access_token": "",
    "llm_model": os.environ.get("LLM_MODEL", "gpt-4o-mini"),
    "llm_base_url": os.environ.get("LLM_BASE_URL", "https://api.openai.com/v1"),
    "confidence_threshold": "0.75",
}

# Only non-sensitive settings are exposed on the public site.
PUBLIC_SETTINGS = [
    "site_title", "hero_proof", "hero_line1", "hero_highlight", "hero_sub",
    "stat_hours", "stat_hours_label", "stat_roi", "stat_roi_label",
    "stat_days", "stat_days_label", "trust_logos", "section_kicker",
    "section_title", "cta_title", "cta_sub", "contact_email", "contact_phone",
    "booking_note", "booking_start", "booking_end", "booking_slot_minutes",
    "booking_weekdays",
]


def hash_pw(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 200_000).hex()
    return digest, salt


def seed():
    with db() as conn:
        conn.executescript(SCHEMA)

        if conn.execute("SELECT COUNT(*) FROM admins").fetchone()[0] == 0:
            digest, salt = hash_pw(ADMIN_PASSWORD)
            conn.execute("INSERT INTO admins (email, password_hash, salt) VALUES (?,?,?)",
                         (ADMIN_EMAIL.lower(), digest, salt))

        for key, value in DEFAULT_SETTINGS.items():
            conn.execute("INSERT OR IGNORE INTO settings (key, value) VALUES (?,?)",
                         (key, value))

        cols = {row[1] for row in conn.execute("PRAGMA table_info(case_studies)")}
        if "verified" not in cols:
            conn.execute("ALTER TABLE case_studies ADD COLUMN verified INTEGER DEFAULT 0")

        if conn.execute("SELECT COUNT(*) FROM services").fetchone()[0] == 0:
            services = [
                ("images/icon-chatbot.png", "WhatsApp AI Agents",
                 "24/7 WhatsApp assistants that reply, qualify, tag and route leads. "
                 "Human review on low-confidence answers — never a rogue auto-send.",
                 "$3,500 setup", "+ $500/mo care", 1),
                ("images/icon-workflow.png", "Workflow Automation",
                 "Intake → routing → approvals → reporting pipelines in Make, Zapier, "
                 "n8n or our own engine, with retries and error alerts.",
                 "$4,500 / flow", "audit-first pricing", 2),
                ("images/icon-document.png", "Document AI & Extraction",
                 "Invoices, contracts, intake forms and email → structured data "
                 "straight into your CRM or ERP.",
                 "$5,000", "per document type", 3),
                ("images/icon-voice.png", "Voice & Phone Agents",
                 "Inbound + outbound AI voice agents for appointment booking, "
                 "after-hours intake and follow-ups.",
                 "$6,000", "+ usage-based minutes", 4),
                ("images/icon-lead.png", "Lead Research & Enrichment",
                 "Agents that find, verify and enrich leads — firmographics, intent "
                 "signals and personalised openers.",
                 "$1,800/mo", "per 500 enriched leads", 5),
                ("images/icon-content.png", "Content Repurposing Engine",
                 "One webinar or podcast → short clips, LinkedIn posts, newsletters "
                 "and blog drafts, auto-scheduled.",
                 "$2,200/mo", "8 pieces / episode", 6),
            ]
            conn.executemany(
                "INSERT INTO services (icon,title,blurb,price,price_sub,sort) "
                "VALUES (?,?,?,?,?,?)", services)

        if conn.execute("SELECT COUNT(*) FROM plans").fetchone()[0] == 0:
            plans = [
                ("Starter", "For a single team proving ROI", "$4,500", "one-time",
                 json.dumps(["1 automation pilot (WhatsApp agent, flow or doc AI)",
                             "Up to 2 integrations (CRM, sheets, email)",
                             "Team training + SOP documentation",
                             "30-day post-launch support"]),
                 0, "Start with Starter", 1),
                ("Growth", "For departments ready to scale", "$9,500",
                 "setup + $1,500/mo",
                 json.dumps(["Up to 3 automations across one department",
                             "Monitoring, error recovery & monthly tuning",
                             "Dedicated automation engineer (Slack channel)",
                             "Quarterly ROI report vs. baseline",
                             "Priority support — 4 business hour response"]),
                 1, "Book Growth Audit", 2),
                ("Enterprise", "For multi-department transformation", "Custom",
                 "annual agreement",
                 json.dumps(["Unlimited automations, multi-department rollout",
                             "On-prem / private-cloud deployment options",
                             "Security review, DPA & compliance support",
                             "Embedded pod: engineer + solution architect",
                             "SLA-backed uptime & executive reporting"]),
                 0, "Talk to Sales", 3),
            ]
            conn.executemany(
                "INSERT INTO plans (name,tagline,price,price_suffix,features,"
                "featured,cta,sort) VALUES (?,?,?,?,?,?,?,?)", plans)

        if conn.execute("SELECT COUNT(*) FROM faqs").fetchone()[0] == 0:
            faqs = [
                ("How is this different from hiring a freelancer or buying a Zapier subscription?",
                 "Freelancers build scripts that break silently; subscriptions move data "
                 "but nobody owns outcomes. We deliver an owned, monitored system: audit, "
                 "build, error recovery, documentation and monthly tuning — tied to a "
                 "measured KPI.", 1),
                ("What does the free audit actually include?",
                 "A 45-minute structured interview, a review of sample data, and a ranked "
                 "list of 5–8 automation candidates with estimated hours saved, build "
                 "complexity and payback period. You keep the document either way.", 2),
                ("How long until we see ROI?",
                 "The pilot goes live in ~14 days; clients typically reclaim 10–25 hours "
                 "per week per automated workflow. Growth engagements average 3.2× "
                 "first-year ROI, verified against a pre-agreed baseline.", 3),
                ("What about security and our client data?",
                 "We sign a DPA, deploy inside your stack where possible, and support "
                 "private-cloud or on-prem for Enterprise. Models are called with "
                 "zero-retention API settings; your data never trains public models.", 4),
                ("What if the automation breaks?",
                 "Every flow ships with monitoring, automatic retry and alerting to a "
                 "shared Slack channel. Growth/Enterprise retainers include a "
                 "4-business-hour response SLA and monthly tuning.", 5),
            ]
            conn.executemany("INSERT INTO faqs (question,answer,sort) VALUES (?,?,?)", faqs)

        if conn.execute("SELECT COUNT(*) FROM case_studies").fetchone()[0] == 0:
            cases = [
                ("68%", "fewer no-shows",
                 "The voice agent confirms and reschedules appointments overnight. "
                 "Front-desk hours dropped by 22 per week.",
                 "Sarah Malik", "Operations Director, Meridian Dental Group — 9 clinics",
                 "images/avatar1.png", 1),
                ("3.1×", "lead-to-close speed",
                 "Enriched leads hit our CRM with personalized openers. Reply rates "
                 "doubled and reps stopped doing data entry.",
                 "Jamie Rodriguez", "Head of Sales, Northgate Realty — 240 agents",
                 "images/avatar2.png", 2),
                ("$214K", "saved in invoice errors / yr",
                 "Document AI reads 4,000 PDF invoices a month into our ERP with 97% "
                 "accuracy. AP stayed flat while volume grew 40%.",
                 "Arjun Kapoor", "CFO, Vistro Logistics — 3PL, 1,200 employees",
                 "images/avatar3.png", 3),
            ]
            conn.executemany(
                "INSERT INTO case_studies (metric,metric_label,quote,name,role,avatar,sort) "
                "VALUES (?,?,?,?,?,?,?)", cases)

        if conn.execute("SELECT COUNT(*) FROM workspaces").fetchone()[0] == 0:
            conn.execute(
                "INSERT INTO workspaces (name,owner_email,plan,message_quota,"
                "messages_used,active,created_at) VALUES (?,?,?,?,?,?,?)",
                ("AI Automation Services — Demo", "hello@ai-automation-service.io",
                 "pro", 5000, 0, 1, now_iso()))

        if conn.execute("SELECT COUNT(*) FROM flows").fetchone()[0] == 0:
            ws = conn.execute("SELECT id FROM workspaces ORDER BY id LIMIT 1").fetchone()
            if ws:
                nodes = {
                    "trigger": {"type": "keyword", "match": "contains",
                                "keywords": ["pricing", "price", "catalog", "demo", "audit"]},
                    "actions": [
                        {"type": "reply",
                         "text": "Thanks for reaching out! Our plans: Starter $4,500 "
                                 "one-time, Growth $9,500 + $1,500/mo, Enterprise custom. "
                                 "Want the free 45-minute audit?"},
                        {"type": "tag", "tags": ["whatsapp", "pricing-intent"]},
                    ],
                }
                conn.execute(
                    "INSERT INTO flows (workspace_id,name,nodes,active,created_at) "
                    "VALUES (?,?,?,?,?)",
                    (ws["id"], "Pricing auto-reply", json.dumps(nodes), 1, now_iso()))

        for item in skills.catalog():
            conn.execute(
                "INSERT OR IGNORE INTO skills (name,description,payload_schema,requires_ai,active) "
                "VALUES (?,?,?,?,1)",
                (item["name"], item["description"], json.dumps(item["payload_schema"]),
                 1 if item["requires_ai"] else 0))
        conn.commit()


# ═══════════════════════════ Auth ═══════════════════════════
def admin_required(f):
    @wraps(f)
    def wrapper(*args, **kwargs):
        if not session.get("admin_id"):
            return jsonify({"error": "auth_required"}), 401
        return f(*args, **kwargs)
    return wrapper


_login_attempts = {}
_login_lock = threading.Lock()


def login_limited(ip):
    with _login_lock:
        hits = [t for t in _login_attempts.get(ip, [])
                if (datetime.now() - t).total_seconds() < 600]
        _login_attempts[ip] = hits
        return len(hits) >= 10


@app.post("/api/admin/login")
def login():
    ip = client_ip()
    if login_limited(ip):
        return jsonify({"error": "Too many attempts. Try again in 10 minutes."}), 429
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    admin = one("SELECT * FROM admins WHERE email=?", (email,))
    ok = False
    if admin:
        digest, _ = hash_pw(password, admin["salt"])
        ok = hmac.compare_digest(digest, admin["password_hash"])
    if not ok:
        with _login_lock:
            _login_attempts.setdefault(ip, []).append(datetime.now())
        return jsonify({"error": "Invalid email or password."}), 401
    with _login_lock:
        _login_attempts.pop(ip, None)
    session.permanent = True
    session["admin_id"] = admin["id"]
    session["admin_email"] = admin["email"]
    log_activity(f"Admin signed in: {email}")
    return jsonify({"ok": True, "email": email})


@app.post("/api/admin/logout")
def logout():
    session.clear()
    return jsonify({"ok": True})


@app.get("/api/admin/me")
def me():
    if not session.get("admin_id"):
        return jsonify({"authenticated": False}), 401
    admin = one("SELECT * FROM admins WHERE id=?", (session["admin_id"],))
    is_default = bool(admin) and hmac.compare_digest(
        hash_pw("Admin@1234", admin["salt"])[0], admin["password_hash"])
    return jsonify({"authenticated": True, "email": session.get("admin_email"),
                    "default_password": is_default})


@app.post("/api/admin/password")
@admin_required
def admin_change_password():
    ip = client_ip()
    if login_limited(ip):
        return jsonify({"error": "Too many attempts. Try again in 10 minutes."}), 429
    data = request.get_json(silent=True) or {}
    current = str(data.get("current") or "")
    new = str(data.get("password") or "")
    if len(new) < 10 or new == "Admin@1234":
        return jsonify({"error": "Use a new password of at least 10 characters."}), 400
    admin = one("SELECT * FROM admins WHERE id=?", (session["admin_id"],))
    if not admin or not hmac.compare_digest(hash_pw(current, admin["salt"])[0], admin["password_hash"]):
        with _login_lock:
            _login_attempts.setdefault(ip, []).append(datetime.now())
        return jsonify({"error": "Your current password is not correct."}), 403
    digest, salt = hash_pw(new)
    x("UPDATE admins SET password_hash=?, salt=? WHERE id=?", (digest, salt, admin["id"]))
    log_activity(f"Admin password changed: {admin['email']}")
    return jsonify({"ok": True})


# ═══════════════════════════ Outbound safety ═══════════════════════════
def safe_outbound_url(url):
    """SSRF allowlist: https only (public), no private/loopback/link-local IPs.
    Localhost is allowed only when ALLOW_LOCAL_WEBHOOKS=1 (developer testing)."""
    try:
        parsed = urlparse(url)
    except Exception:
        return False
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False
    host = parsed.hostname.lower()
    if host in ("localhost", "127.0.0.1", "::1"):
        return os.environ.get("ALLOW_LOCAL_WEBHOOKS") == "1"
    if parsed.scheme != "https":
        return False
    try:
        ip = ipaddress.ip_address(socket.gethostbyname(host))
    except (socket.gaierror, ValueError):
        return False
    if (ip.is_private or ip.is_loopback or ip.is_link_local
            or ip.is_reserved or ip.is_multicast):
        return False
    return True


def http_post_json(url, payload, extra_headers=None, timeout=8):
    if not safe_outbound_url(url):
        return {"status": "error", "error": "URL blocked by SSRF allowlist (https + public host required)",
                "http_status": 0}
    headers = {"Content-Type": "application/json", "User-Agent": "ai-automation-service/1.0"}
    headers.update(extra_headers or {})
    req = urllib.request.Request(url, data=json.dumps(payload).encode(),
                                 headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            code = resp.getcode()
        return {"status": "ok" if code < 400 else "error", "http_status": code}
    except Exception as exc:
        return {"status": "error", "error": str(exc)[:400], "http_status": 0}


# ═══════════════════════════ Public API ═══════════════════════════
def _slug(text):
    return re.sub(r"[^a-z0-9]+", "-", str(text or "").lower()).strip("-")[:80]


def site_content():
    settings = {row["key"]: row["value"] for row in q("SELECT key,value FROM settings")}
    settings = {k: settings.get(k, "") for k in PUBLIC_SETTINGS}
    services = q("SELECT id,icon,title,blurb,price,price_sub FROM services "
                 "WHERE active=1 ORDER BY sort,id")
    for service in services:
        service["slug"] = _slug(service["title"])
    plans = q("SELECT id,name,tagline,price,price_suffix,features,featured,cta "
              "FROM plans WHERE active=1 ORDER BY sort,id")
    for plan in plans:
        try:
            plan["features"] = json.loads(plan["features"])
        except Exception:
            plan["features"] = []
    faqs = q("SELECT id,question,answer FROM faqs WHERE active=1 ORDER BY sort,id")
    cases = q("SELECT id,metric,metric_label,quote,name,role,avatar FROM case_studies "
              "WHERE active=1 AND verified=1 ORDER BY sort,id")
    templates = q("SELECT slug,name,category,description,graph,required_integrations "
                  "FROM public_templates WHERE active=1 ORDER BY sort,id")
    for template in templates:
        try:
            template["required_integrations"] = json.loads(
                template["required_integrations"] or "[]")
        except Exception:
            template["required_integrations"] = []
        try:
            template["graph"] = json.loads(template["graph"] or "[]")
        except Exception:
            template["graph"] = []
    return {"settings": settings, "services": services, "plans": plans,
            "faqs": faqs, "case_studies": cases, "templates": templates,
            "facts": {"services": len(services), "templates": len(templates),
                      "plans": len(plans), "faqs": len(faqs)},
            "year": datetime.now().year}


@app.get("/api/public/content")
def public_content():
    return jsonify(site_content())


EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$")


def create_lead_record(name, email, company, team, bottleneck, source="website", enqueue=True):
    ts = now_iso()
    lead_id = x(
        "INSERT INTO leads (name,email,company,team,bottleneck,status,notes,value,"
        "source,created_at,updated_at) VALUES (?,?,?,?,?,'new','',0,?,?,?)",
        (name, email, company, team, bottleneck, source, ts, ts))
    log_activity(f"New lead via {source}: {name} ({company})", lead_id)
    if enqueue:
        enqueue_job("lead.automation", {"lead_id": lead_id})
    return lead_id


@app.post("/api/leads")
def create_lead():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()[:120]
    email = (data.get("email") or "").strip().lower()[:160]
    company = (data.get("company") or "").strip()[:160]
    team = (data.get("team") or "").strip()[:20]
    bottleneck = (data.get("bottleneck") or "").strip()[:2000]
    if not name or not company or not EMAIL_RE.match(email):
        return jsonify({"error": "Please provide your name, company and a valid work email."}), 400
    lead_id = create_lead_record(name, email, company, team, bottleneck, source="website")
    return jsonify({"ok": True, "lead_id": lead_id}), 201


# ═══════════════════════════ Demo chat ═══════════════════════════
DEMO_RULES = [
    (re.compile(r"\b(book|demo|audit|call|meeting|consult)\b", re.I),
     "Great — the free audit is a 45-minute working session. We map 5–8 automation "
     "opportunities, estimate hours saved, and give you the ranked list either way. "
     "Leave your work email on the audit form and we'll book it within one business day.",
     0.93),
    (re.compile(r"\b(price|pricing|cost|plan|how much|budget)\b", re.I),
     "Our plans: Starter $4,500 one-time (one pilot), Growth $9,500 setup + $1,500/mo "
     "(up to 3 automations, monitoring and monthly tuning), Enterprise custom. Every "
     "engagement starts with a free audit, so you only pay once the ROI case is clear.",
     0.92),
    (re.compile(r"\b(catalog|service|services|whatsapp|chatbot|agent|what do you do)\b", re.I),
     "We build six systems: WhatsApp AI agents, workflow automation, document AI, "
     "voice agents, lead enrichment and content repurposing. Most clients start with "
     "the WhatsApp agent because it answers, qualifies and routes leads 24/7.",
     0.9),
    (re.compile(r"\b(roi|save|saved|hours|time|payback)\b", re.I),
     "Clients typically reclaim 20+ hours per client per week, with an average 3.2× "
     "first-year ROI measured against a pre-agreed baseline. The pilot usually goes "
     "live about 14 days after the audit.",
     0.9),
]


def _demo_lead(message):
    stamp = int(time.time())
    email = f"demo-{stamp}-{secrets.token_hex(2)}@ai-automation-service.io"
    lead_id = create_lead_record("Demo visitor", email, "Live demo", "11–50",
                                 message[:500], source="demo-chat")
    return lead_id


@app.post("/api/demo/chat")
def demo_chat():
    started = time.perf_counter()
    data = request.get_json(silent=True) or {}
    message = (data.get("message") or "").strip()[:1000]
    if not message:
        return jsonify({"error": "message is required"}), 400
    history = data.get("history") if isinstance(data.get("history"), list) else []

    lead_id = None
    reply = None
    confidence = 0.5
    engine_used = "rules"
    for pattern, text, conf in DEMO_RULES:
        if pattern.search(message):
            reply, confidence, engine_used = text, conf, "rules"
            if re.search(r"\b(book|demo|audit|call|meeting|consult)\b", message, re.I):
                lead_id = _demo_lead(message)
            break

    if reply is None:
        result = llm.demo_reply(message, history)
        reply = result["reply"]
        confidence = result["confidence"]
        engine_used = result["engine"]

    if lead_id is None and re.search(r"\b(book|demo|audit|hire|quote|proposal)\b",
                                     message, re.I):
        lead_id = _demo_lead(message)

    elapsed = max(1, int((time.perf_counter() - started) * 1000))
    return jsonify({"reply": reply, "confidence": confidence,
                    "lead_created": lead_id is not None, "lead_id": lead_id,
                    "engine": engine_used, "latency_ms": elapsed})


# ═══════════════════════════ Email ═══════════════════════════
def ack_body(lead):
    subject = "We received your Automation Audit request"
    body = (
        f"Hi {lead['name']},\n\n"
        f"Thanks for reaching out about automating operations at {lead['company']}.\n\n"
        "I'll personally review your note and come back within one business day with:\n"
        "  1. A ranked list of 5–8 automation opportunities in your business\n"
        "  2. Estimated hours saved per week for each\n"
        "  3. A proposed pilot we can ship in ~14 days\n\n"
        "If you have process docs or screen-recordings handy, just reply to this email.\n\n"
        "— AI Automation Services\nhello@ai-automation-service.io")
    return subject, body


def send_or_queue_email(to_email, subject, body, lead_id=None, bypass_gate=False):
    body = absolute_links(body)
    host = os.environ.get("SMTP_HOST")
    if host:
        try:
            msg = EmailMessage()
            msg["From"] = os.environ.get("SMTP_FROM", ADMIN_EMAIL)
            msg["To"], msg["Subject"] = to_email, subject
            msg.set_content(body)
            port = int(os.environ.get("SMTP_PORT", "587"))
            with smtplib.SMTP(host, port, timeout=15) as smtp:
                if os.environ.get("SMTP_TLS", "1") == "1":
                    smtp.starttls()
                if os.environ.get("SMTP_USER"):
                    smtp.login(os.environ["SMTP_USER"], os.environ.get("SMTP_PASS", ""))
                smtp.send_message(msg)
            x("INSERT INTO email_queue (ts,to_email,subject,body,status,error) "
              "VALUES (?,?,?,?,'sent',NULL)", (now_iso(), to_email, subject, body))
            log_automation("email", f"Email sent to {to_email}: {subject[:80]}", "ok")
            return "sent"
        except Exception as exc:
            x("INSERT INTO email_queue (ts,to_email,subject,body,status,error) "
              "VALUES (?,?,?,?,'failed',?)",
              (now_iso(), to_email, subject, body, str(exc)[:400]))
            log_automation("email", f"Send to {to_email} failed: {exc}", "error")
            return "failed"
    x("INSERT INTO email_queue (ts,to_email,subject,body,status,error) "
      "VALUES (?,?,?,?,'queued','SMTP not configured — set SMTP_HOST env var to send')",
      (now_iso(), to_email, subject, body))
    log_automation("email", f"Email queued for {to_email} (SMTP not configured)", "queued")
    return "queued"


# ═══════════════════════════ WhatsApp core ═══════════════════════════
def default_workspace():
    row = one("SELECT id FROM workspaces WHERE active=1 ORDER BY id LIMIT 1")
    if row:
        return row["id"]
    return x("INSERT INTO workspaces (name,owner_email,plan,message_quota,"
             "messages_used,active,created_at) VALUES (?,?,?,?,?,?,?)",
             ("Default workspace", ADMIN_EMAIL, "free", 500, 0, 1, now_iso()))


def wa_credentials():
    token = (os.environ.get("META_ACCESS_TOKEN") or setting("whatsapp_access_token")).strip()
    phone_id = (os.environ.get("META_PHONE_NUMBER_ID")
                or setting("whatsapp_phone_number_id")).strip()
    return token, phone_id


def upsert_wa_contact(workspace_id, phone, name=""):
    phone = re.sub(r"[^\d+]", "", str(phone))[:20]
    if not phone:
        return None
    row = one("SELECT * FROM wa_contacts WHERE workspace_id=? AND phone=?",
              (workspace_id, phone))
    ts = now_iso()
    if row:
        if name and name != row["name"]:
            x("UPDATE wa_contacts SET name=?, last_seen=? WHERE id=?",
              (name[:120], ts, row["id"]))
        else:
            x("UPDATE wa_contacts SET last_seen=? WHERE id=?", (ts, row["id"]))
        return row["id"]
    return x("INSERT INTO wa_contacts (workspace_id,phone,name,tags,last_seen,created_at) "
             "VALUES (?,?,?,?,?,?)", (workspace_id, phone, name[:120], "[]", ts, ts))


def create_review(kind, ref_id, confidence, payload):
    review_id = x(
        "INSERT INTO reviews (ts,kind,ref_id,confidence,payload,status) "
        "VALUES (?,?,?,?,?,'pending')",
        (now_iso(), kind, ref_id, float(confidence), json.dumps(payload, default=str)))
    log_automation("review", f"Review #{review_id} created ({kind}, confidence "
                              f"{float(confidence):.2f})", "pending")
    return review_id


def wa_send(workspace_id, phone, body, confidence=1.0, ai_generated=False,
            bypass_gate=False, contact_id=None):
    body = (body or "").strip()
    if not body:
        return "empty"
    threshold = confidence_threshold()
    workspace = one("SELECT * FROM workspaces WHERE id=?", (workspace_id,))
    if not workspace:
        workspace_id = default_workspace()
        workspace = one("SELECT * FROM workspaces WHERE id=?", (workspace_id,))
    contact_id = contact_id or upsert_wa_contact(workspace_id, phone)
    ts = now_iso()

    if ai_generated and not bypass_gate and confidence < threshold:
        x("INSERT INTO wa_messages (ts,workspace_id,contact_id,direction,body,status,"
          "confidence,needs_review) VALUES (?,?,?,'out',?,'held',?,1)",
          (ts, workspace_id, contact_id, body, float(confidence)))
        create_review("whatsapp", contact_id, confidence,
                      {"workspace_id": workspace_id, "phone": phone, "body": body})
        log_automation("whatsapp", f"Reply to {phone} held for human review "
                                    f"(confidence {confidence:.2f} < {threshold:.2f})", "review")
        return "review"

    token, phone_id = wa_credentials()
    status = "queued"
    error = None
    if token and phone_id:
        result = http_post_json(
            f"https://graph.facebook.com/v21.0/{phone_id}/messages",
            {"messaging_product": "whatsapp", "to": phone, "type": "text",
             "text": {"body": body[:4096]}},
            {"Authorization": "Bearer " + token}, timeout=12)
        status = "sent" if result["status"] == "ok" else "failed"
        error = result.get("error")

    message_id = x(
        "INSERT INTO wa_messages (ts,workspace_id,contact_id,direction,body,status,"
        "confidence,needs_review) VALUES (?,?,?,'out',?,?,?,0)",
        (ts, workspace_id, contact_id, body, status, float(confidence)))
    x("UPDATE workspaces SET messages_used=messages_used+1 WHERE id=?", (workspace_id,))
    log_automation("whatsapp", f"Outbound to {phone}: {status}"
                                + (f" ({error})" if error else ""),
                   "ok" if status in ("sent", "queued") else "error")
    return status


def flow_matches(nodes, text):
    trig = (nodes or {}).get("trigger") or {}
    keywords = trig.get("keywords") or []
    if not keywords:
        return False
    low = text.lower()
    mode = trig.get("match", "contains")
    try:
        if mode == "regex":
            return any(re.search(k, text, re.I) for k in keywords)
    except re.error:
        return False
    if mode == "exact":
        return low.strip() in [str(k).lower() for k in keywords]
    return any(str(k).lower() in low for k in keywords)


def respond_to_whatsapp(workspace_id, contact_id, phone, text):
    """Run the best matching flow, else a confidence-gated AI reply."""
    flows = q("SELECT * FROM flows WHERE workspace_id=? AND active=1 ORDER BY id",
              (workspace_id,))
    for flow in flows:
        try:
            nodes = json.loads(flow["nodes"])
        except Exception:
            continue
        if not flow_matches(nodes, text):
            continue
        for action in nodes.get("actions", []):
            kind = action.get("type")
            if kind == "reply":
                wa_send(workspace_id, phone, action.get("text", ""),
                        confidence=1.0, contact_id=contact_id)
            elif kind == "ai_reply":
                result = llm.demo_reply(text, overrides=store.llm_config())
                wa_send(workspace_id, phone, result["reply"],
                        confidence=result["confidence"], ai_generated=True,
                        contact_id=contact_id)
            elif kind == "tag":
                tags = action.get("tags") or []
                row = one("SELECT tags FROM wa_contacts WHERE id=?", (contact_id,))
                try:
                    current = json.loads(row["tags"]) if row else []
                except Exception:
                    current = []
                merged = sorted(set(current) | set(tags))
                x("UPDATE wa_contacts SET tags=? WHERE id=?",
                  (json.dumps(merged), contact_id))
            elif kind == "create_lead":
                create_lead_record("WhatsApp lead", f"wa-{re.sub(r'[^0-9]', '', phone)}"
                                   "@whatsapp.local", action.get("company", "WhatsApp"),
                                   "—", text[:500], source="whatsapp")
        store.log("whatsapp", f"Flow “{flow['name']}” handled message from {phone}", "ok")
        return

    result = llm.demo_reply(text, overrides=store.llm_config())
    wa_send(workspace_id, phone, result["reply"], confidence=result["confidence"],
            ai_generated=True, contact_id=contact_id)


@app.get("/api/webhook")
def whatsapp_verify():
    mode = request.args.get("hub.mode", "")
    token = request.args.get("hub.verify_token", "")
    challenge = request.args.get("hub.challenge", "")
    expected = (os.environ.get("META_VERIFY_TOKEN")
                or setting("whatsapp_verify_token", "")).strip()
    if mode == "subscribe" and expected and hmac.compare_digest(token, expected):
        return challenge, 200, {"Content-Type": "text/plain"}
    return jsonify({"error": "verification_failed"}), 403


@app.post("/api/webhook")
def whatsapp_webhook():
    raw = request.get_data()
    signature = request.headers.get("X-Hub-Signature-256", "")
    secret = os.environ.get("META_APP_SECRET", "").strip()
    if signature:
        if not secret:
            return jsonify({"error": "app_secret_not_configured"}), 401
        expected = "sha256=" + hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, signature):
            return jsonify({"error": "bad_signature"}), 401
    elif secret:
        return jsonify({"error": "missing_signature"}), 401

    try:
        data = json.loads(raw.decode("utf-8") or "{}")
    except Exception:
        return jsonify({"error": "bad_json"}), 400

    workspace_id = default_workspace()
    handled = 0
    for entry in data.get("entry", []):
        for change in entry.get("changes", []):
            value = change.get("value") or {}
            profiles = {c.get("wa_id"): (c.get("profile") or {}).get("name", "")
                        for c in value.get("contacts", [])}
            for message in value.get("messages", []):
                phone = message.get("from")
                if not phone:
                    continue
                text = ((message.get("text") or {}).get("body")
                        or (message.get("button") or {}).get("text")
                        or (message.get("interactive") or {}).get("button_reply", {}).get("title")
                        or "").strip()
                contact_id = upsert_wa_contact(workspace_id, phone, profiles.get(phone, ""))
                if not contact_id:
                    continue
                x("INSERT INTO wa_messages (ts,workspace_id,contact_id,direction,body,"
                  "status,confidence,needs_review) VALUES (?,?,?,'in',?,'received',1.0,0)",
                  (now_iso(), workspace_id, contact_id, text[:4000]))
                log_automation("whatsapp", f"Inbound from {phone}: {text[:120]}", "ok")
                if text:
                    respond_to_whatsapp(workspace_id, contact_id, phone, text)
                handled += 1
    return jsonify({"ok": True, "handled": handled})


# ═══════════════════════════ Engine store adapter ═══════════════════════════
class EngineStore:
    @property
    def threshold(self):
        return confidence_threshold()

    def get_lead(self, lead_id):
        return one("SELECT * FROM leads WHERE id=?", (lead_id,))

    def set_lead_status(self, lead_id, status):
        x("UPDATE leads SET status=?, updated_at=? WHERE id=?",
          (status, now_iso(), lead_id))

    def setting(self, key, default=""):
        return setting(key, default)

    def log(self, kind, detail, status="ok"):
        log_automation(kind, detail, status)

    def activity(self, message, lead_id=None):
        log_activity(message, lead_id)

    def ack_body(self, lead):
        return ack_body(lead)

    def queue_email(self, to_email, subject, body, lead_id=None):
        return send_or_queue_email(to_email, subject, body, lead_id)

    def http_post(self, url, payload, headers=None):
        result = http_post_json(url, payload, headers)
        log_automation("webhook", f"POST {url[:100]} → "
                                  f"{result.get('http_status') or 'error'}"
                                  + (f" ({result.get('error')})" if result.get("error") else ""),
                       "ok" if result["status"] == "ok" else
                       ("skipped" if result.get("http_status") == 0 else "error"))
        return result

    def get_template(self, template_key):
        return one("SELECT * FROM workflows WHERE template_key=?", (template_key,))

    def save_template(self, template_key, name, steps, status="inactive"):
        x("INSERT OR IGNORE INTO workflows (name,template_key,steps,status,created_at) "
          "VALUES (?,?,?,?,?)",
          (name, template_key, json.dumps(steps), status, now_iso()))

    def create_review(self, kind, ref_id, confidence, payload):
        return create_review(kind, ref_id, confidence, payload)

    def llm_config(self):
        return {
            "api_key": os.environ.get("LLM_API_KEY", "").strip(),
            "base_url": (setting("llm_base_url")
                         or os.environ.get("LLM_BASE_URL", "https://api.openai.com/v1")),
            "model": setting("llm_model") or os.environ.get("LLM_MODEL", "gpt-4o-mini"),
        }

    def llm_qualify(self, lead):
        return llm.qualify_lead(lead, self.llm_config())

    def llm_draft(self, lead, qualification):
        return llm.draft_reply(lead, qualification, self.llm_config())

    def wa_send(self, workspace_id, phone, body, confidence=1.0,
                ai_generated=False, bypass_gate=False):
        return wa_send(workspace_id, phone, body, confidence=confidence,
                       ai_generated=ai_generated, bypass_gate=bypass_gate)

    def default_workspace(self):
        return default_workspace()


store = EngineStore()


# ═══════════════════════════ Durable jobs ═══════════════════════════
def enqueue_job(kind, payload):
    return x("INSERT INTO jobs (ts,kind,payload,status,attempts,next_retry_at) "
             "VALUES (?,?,?,'pending',0,?)",
             (now_iso(), kind, json.dumps(payload, default=str), now_iso()))


def _job_lead_automation(payload):
    lead_id = int(payload.get("lead_id"))
    engine.run_lead(store, lead_id)


JOB_HANDLERS = {
    "lead.automation": _job_lead_automation,
}


def process_one_job():
    row = one("SELECT * FROM jobs WHERE status='pending' "
              "AND (next_retry_at IS NULL OR next_retry_at<=?) ORDER BY id LIMIT 1",
              (now_iso(),))
    if not row:
        return False
    x("UPDATE jobs SET status='running' WHERE id=?", (row["id"],))
    try:
        payload = json.loads(row["payload"] or "{}")
        handler = JOB_HANDLERS.get(row["kind"])
        if not handler:
            raise ValueError(f"unknown job kind: {row['kind']}")
        handler(payload)
        x("UPDATE jobs SET status='done', error=NULL, next_retry_at=NULL WHERE id=?",
          (row["id"],))
    except Exception as exc:
        attempts = int(row["attempts"]) + 1
        if attempts >= 3:
            x("UPDATE jobs SET status='failed', attempts=?, error=? WHERE id=?",
              (attempts, str(exc)[:1000], row["id"]))
            log_automation("job", f"Job #{row['id']} ({row['kind']}) failed permanently: "
                                  f"{exc}", "error")
        else:
            retry_at = (datetime.now(timezone.utc)
                        + timedelta(seconds=min(60, 5 * attempts))).isoformat(timespec="seconds")
            x("UPDATE jobs SET status='pending', attempts=?, error=?, next_retry_at=? "
              "WHERE id=?", (attempts, str(exc)[:1000], retry_at, row["id"]))
            log_automation("job", f"Job #{row['id']} ({row['kind']}) failed; retry "
                                  f"{attempts}/3 at {retry_at}: {exc}", "error")
    return True


_worker_started = False
_worker_lock = threading.Lock()


def worker_loop():
    while True:
        try:
            while process_one_job():
                time.sleep(0.02)
        except Exception:
            pass
        time.sleep(0.5)


def start_worker():
    global _worker_started
    with _worker_lock:
        if _worker_started or os.environ.get("DISABLE_WORKER") == "1":
            return
        thread = threading.Thread(target=worker_loop, name="automation-worker", daemon=True)
        thread.start()
        _worker_started = True


# ═══════════════════════════ Admin: dashboard ═══════════════════════════
@app.get("/api/admin/dashboard")
@admin_required
def dashboard():
    total = one("SELECT COUNT(*) AS c FROM leads")["c"]
    week_ago = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat(timespec="seconds")
    new_week = one("SELECT COUNT(*) AS c FROM leads WHERE created_at>=?", (week_ago,))["c"]
    won = one("SELECT COUNT(*) AS c FROM leads WHERE status='won'")["c"]
    pipeline = one("SELECT COALESCE(SUM(value),0) AS v FROM leads "
                   "WHERE status IN ('new','contacted','qualified')")["v"]
    by_status = {row["status"]: row["c"] for row in
                 q("SELECT status,COUNT(*) AS c FROM leads GROUP BY status")}
    recent_leads = q("SELECT id,name,company,email,status,created_at FROM leads "
                     "ORDER BY id DESC LIMIT 6")
    recent_activity = q("SELECT ts,message FROM activity ORDER BY id DESC LIMIT 8")
    wa_today = one("SELECT COUNT(*) AS c FROM wa_messages WHERE direction='in' AND ts>=?",
                   (week_ago,))["c"]
    pending_reviews = one("SELECT COUNT(*) AS c FROM reviews WHERE status='pending'")["c"]
    return jsonify({"total_leads": total, "new_this_week": new_week, "won": won,
                    "pipeline_value": pipeline, "by_status": by_status,
                    "recent_leads": recent_leads, "recent_activity": recent_activity,
                    "wa_messages_today": wa_today, "pending_reviews": pending_reviews})


# ═══════════════════════════ Admin: leads ═══════════════════════════
LEAD_STATUSES = {"new", "contacted", "qualified", "won", "lost"}


@app.get("/api/admin/leads")
@admin_required
def list_leads():
    status = request.args.get("status", "").strip()
    search = request.args.get("q", "").strip().lower()
    sql, args = "SELECT * FROM leads WHERE 1=1", []
    if status in LEAD_STATUSES:
        sql += " AND status=?"
        args.append(status)
    if search:
        sql += (" AND (lower(name) LIKE ? OR lower(company) LIKE ? OR lower(email) LIKE ? "
                "OR lower(bottleneck) LIKE ?)")
        args += [f"%{search}%"] * 4
    sql += " ORDER BY id DESC LIMIT 500"
    return jsonify({"leads": q(sql, args)})


@app.get("/api/admin/leads/<int:lead_id>")
@admin_required
def get_lead(lead_id):
    lead = one("SELECT * FROM leads WHERE id=?", (lead_id,))
    if not lead:
        abort(404)
    return jsonify({"lead": lead})


@app.put("/api/admin/leads/<int:lead_id>")
@admin_required
def update_lead(lead_id):
    lead = one("SELECT * FROM leads WHERE id=?", (lead_id,))
    if not lead:
        abort(404)
    data = request.get_json(silent=True) or {}
    status = data.get("status", lead["status"])
    if status not in LEAD_STATUSES:
        return jsonify({"error": f"Invalid status. Use one of {sorted(LEAD_STATUSES)}"}), 400
    try:
        value = float(data.get("value", lead["value"]) or 0)
    except (TypeError, ValueError):
        return jsonify({"error": "value must be a number"}), 400
    notes = (data.get("notes") if data.get("notes") is not None else lead["notes"])[:5000]
    x("UPDATE leads SET status=?, value=?, notes=?, updated_at=? WHERE id=?",
      (status, value, notes, now_iso(), lead_id))
    if status != lead["status"]:
        log_activity(f"Lead #{lead_id} ({lead['name']}) status: {lead['status']} → {status}",
                     lead_id)
    return jsonify({"ok": True})


@app.delete("/api/admin/leads/<int:lead_id>")
@admin_required
def delete_lead(lead_id):
    lead = one("SELECT name FROM leads WHERE id=?", (lead_id,))
    x("DELETE FROM leads WHERE id=?", (lead_id,))
    log_activity(f"Lead #{lead_id} ({lead['name'] if lead else 'unknown'}) deleted")
    return jsonify({"ok": True})


@app.get("/api/admin/leads/export.csv")
@admin_required
def export_leads():
    columns = ["id", "created_at", "name", "email", "company", "team", "bottleneck",
               "status", "value", "source", "notes"]

    def cell(value):
        text = "" if value is None else str(value)
        # Visitors type these fields: stop spreadsheets from running them as formulas.
        return "'" + text if text.startswith(("=", "+", "-", "@", "\t", "\r")) else text

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(columns)
    for row in q("SELECT * FROM leads ORDER BY id DESC"):
        writer.writerow([cell(row.get(name)) for name in columns])
    return Response("\ufeff" + output.getvalue(), mimetype="text/csv",
                    headers={"Content-Disposition": "attachment; filename=leads.csv"})


@app.post("/api/admin/leads/<int:lead_id>/resend-ack")
@admin_required
def resend_ack(lead_id):
    lead = one("SELECT * FROM leads WHERE id=?", (lead_id,))
    if not lead:
        abort(404)
    subject = "We received your Automation Audit request"
    body = (f"Hi {lead['name']},\n\nJust bumping this to the top of your inbox — we "
            f"received your request and will come back within one business day with "
            f"your ranked automation shortlist.\n\n— AI Automation Services")
    status = send_or_queue_email(lead["email"], subject, body, lead_id)
    return jsonify({"ok": True, "status": status})


# ═══════════════════════════ Admin: generic CRUD ═══════════════════════════
CRUD = {
    "services": {"table": "services",
                 "fields": ["icon", "title", "blurb", "price", "price_sub", "sort", "active"]},
    "plans": {"table": "plans",
              "fields": ["name", "tagline", "price", "price_suffix", "features",
                         "featured", "cta", "sort", "active"]},
    "faqs": {"table": "faqs", "fields": ["question", "answer", "sort", "active"]},
    "case_studies": {"table": "case_studies",
                     "fields": ["metric", "metric_label", "quote", "name", "role",
                                "avatar", "verified", "sort", "active"]},
}


def coerce(field, value):
    if field == "sort":
        try:
            return int(value or 0)
        except (TypeError, ValueError):
            return 0
    if field in ("active", "featured", "verified"):
        return 1 if str(value).lower() in ("1", "true", "on", "yes") else 0
    return ("" if value is None else str(value))[:4000]


@app.get("/api/admin/<resource>")
@admin_required
def admin_list(resource):
    cfg = CRUD.get(resource)
    if not cfg:
        abort(404)
    rows = q(f"SELECT * FROM {cfg['table']} ORDER BY sort,id")
    if resource == "plans":
        for row in rows:
            try:
                row["features"] = json.loads(row["features"])
            except Exception:
                row["features"] = []
    return jsonify({"items": rows})


@app.post("/api/admin/<resource>")
@admin_required
def admin_create(resource):
    cfg = CRUD.get(resource)
    if not cfg:
        abort(404)
    data = request.get_json(silent=True) or {}
    cols, vals = [], []
    for field in cfg["fields"]:
        if field == "features":
            feats = data.get("features", [])
            vals.append(json.dumps(feats if isinstance(feats, list)
                                   else str(feats).split("\n")))
        else:
            vals.append(coerce(field, data.get(field)))
        cols.append(field)
    rid = x(f"INSERT INTO {cfg['table']} ({','.join(cols)}) "
            f"VALUES ({','.join('?' * len(cols))})", vals)
    log_activity(f"{resource} #{rid} created")
    return jsonify({"ok": True, "id": rid}), 201


@app.put("/api/admin/<resource>/<int:item_id>")
@admin_required
def admin_update(resource, item_id):
    cfg = CRUD.get(resource)
    if not cfg:
        abort(404)
    data = request.get_json(silent=True) or {}
    sets, vals = [], []
    for field in cfg["fields"]:
        if field in data:
            if field == "features":
                feats = data["features"]
                vals.append(json.dumps(feats if isinstance(feats, list)
                                       else str(feats).split("\n")))
            else:
                vals.append(coerce(field, data[field]))
            sets.append(f"{field}=?")
    if not sets:
        return jsonify({"error": "no fields to update"}), 400
    vals.append(item_id)
    x(f"UPDATE {cfg['table']} SET {','.join(sets)} WHERE id=?", vals)
    return jsonify({"ok": True})


@app.delete("/api/admin/<resource>/<int:item_id>")
@admin_required
def admin_delete(resource, item_id):
    cfg = CRUD.get(resource)
    if not cfg:
        abort(404)
    x(f"DELETE FROM {cfg['table']} WHERE id=?", (item_id,))
    log_activity(f"{resource} #{item_id} deleted")
    return jsonify({"ok": True})


# ═══════════════════════════ Admin: settings ═══════════════════════════
EDITABLE_SETTINGS = [
    "site_title", "hero_proof", "hero_line1", "hero_highlight", "hero_sub",
    "stat_hours", "stat_hours_label", "stat_roi", "stat_roi_label",
    "stat_days", "stat_days_label", "trust_logos", "section_kicker",
    "section_title", "cta_title", "cta_sub", "contact_email", "contact_phone",
    "automation_webhook", "auto_ack",
    "whatsapp_verify_token", "whatsapp_phone_number_id", "whatsapp_access_token",
    "llm_model", "llm_base_url", "confidence_threshold",
]


@app.get("/api/admin/settings")
@admin_required
def get_settings():
    return jsonify({key: setting(key) for key in EDITABLE_SETTINGS})


@app.put("/api/admin/settings")
@admin_required
def put_settings():
    data = request.get_json(silent=True) or {}
    changed = []
    for key in EDITABLE_SETTINGS:
        if key in data:
            value = str(data[key])[:4000]
            if key == "confidence_threshold":
                try:
                    value = str(max(0.0, min(1.0, float(value))))
                except (TypeError, ValueError):
                    continue
            set_setting(key, value)
            changed.append(key)
    log_activity(f"Settings updated: {', '.join(changed) or 'nothing'}")
    return jsonify({"ok": True, "changed": changed})


# ═══════════════════════════ Admin: workspaces ═══════════════════════════
def workspace_stats(workspace):
    workspace["contacts"] = one("SELECT COUNT(*) AS c FROM wa_contacts "
                                "WHERE workspace_id=?", (workspace["id"],))["c"]
    workspace["last_message"] = one(
        "SELECT ts FROM wa_messages WHERE workspace_id=? ORDER BY id DESC LIMIT 1",
        (workspace["id"],))
    return workspace


@app.get("/api/admin/workspaces")
@admin_required
def list_workspaces():
    rows = q("SELECT * FROM workspaces ORDER BY id")
    return jsonify({"workspaces": [workspace_stats(row) for row in rows]})


@app.post("/api/admin/workspaces")
@admin_required
def create_workspace():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()[:120]
    if not name:
        return jsonify({"error": "name is required"}), 400
    try:
        quota = int(data.get("message_quota") or 500)
    except (TypeError, ValueError):
        quota = 500
    wid = x("INSERT INTO workspaces (name,owner_email,plan,message_quota,"
            "messages_used,active,created_at) VALUES (?,?,?,?,0,1,?)",
            (name, (data.get("owner_email") or "")[:160],
             (data.get("plan") or "free")[:20], max(0, quota), now_iso()))
    return jsonify({"ok": True, "id": wid}), 201


@app.put("/api/admin/workspaces/<int:workspace_id>")
@admin_required
def update_workspace(workspace_id):
    row = one("SELECT * FROM workspaces WHERE id=?", (workspace_id,))
    if not row:
        abort(404)
    data = request.get_json(silent=True) or {}
    if data.get("reset_quota"):
        x("UPDATE workspaces SET messages_used=0 WHERE id=?", (workspace_id,))
    fields, vals = [], []
    for field in ("name", "owner_email", "plan"):
        if field in data:
            fields.append(f"{field}=?")
            vals.append(str(data[field])[:160])
    if "message_quota" in data:
        try:
            fields.append("message_quota=?")
            vals.append(max(0, int(data["message_quota"])))
        except (TypeError, ValueError):
            pass
    if "active" in data:
        fields.append("active=?")
        vals.append(1 if data["active"] else 0)
    if fields:
        vals.append(workspace_id)
        x(f"UPDATE workspaces SET {','.join(fields)} WHERE id=?", vals)
    return jsonify({"ok": True})


@app.delete("/api/admin/workspaces/<int:workspace_id>")
@admin_required
def delete_workspace(workspace_id):
    x("DELETE FROM workspaces WHERE id=?", (workspace_id,))
    return jsonify({"ok": True})


# ═══════════════════════════ Admin: flows ═══════════════════════════
def validate_flow_nodes(nodes):
    if not isinstance(nodes, dict):
        raise ValueError("nodes must be a JSON object")
    trigger = nodes.get("trigger")
    actions = nodes.get("actions")
    if not isinstance(trigger, dict) or not isinstance(trigger.get("keywords"), list):
        raise ValueError("nodes.trigger.keywords must be a list")
    if not isinstance(actions, list) or not actions:
        raise ValueError("nodes.actions must be a non-empty list")
    allowed = {"reply", "ai_reply", "tag", "create_lead"}
    for action in actions:
        if not isinstance(action, dict) or action.get("type") not in allowed:
            raise ValueError(f"each action needs a type in {sorted(allowed)}")
    return nodes


@app.get("/api/admin/flows")
@admin_required
def list_flows():
    rows = q("SELECT * FROM flows ORDER BY id")
    for row in rows:
        try:
            row["nodes"] = json.loads(row["nodes"])
        except Exception:
            row["nodes"] = {}
    return jsonify({"flows": rows})


@app.post("/api/admin/flows")
@admin_required
def create_flow():
    data = request.get_json(silent=True) or {}
    try:
        nodes = validate_flow_nodes(data.get("nodes") if isinstance(data.get("nodes"), dict)
                                    else json.loads(data.get("nodes") or "{}"))
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400
    workspace_id = int(data.get("workspace_id") or default_workspace())
    fid = x("INSERT INTO flows (workspace_id,name,nodes,active,created_at) "
            "VALUES (?,?,?,?,?)",
            (workspace_id, (data.get("name") or "Untitled flow")[:120],
             json.dumps(nodes), 1 if data.get("active", True) else 0, now_iso()))
    return jsonify({"ok": True, "id": fid}), 201


@app.put("/api/admin/flows/<int:flow_id>")
@admin_required
def update_flow(flow_id):
    row = one("SELECT * FROM flows WHERE id=?", (flow_id,))
    if not row:
        abort(404)
    data = request.get_json(silent=True) or {}
    sets, vals = [], []
    if "nodes" in data:
        try:
            nodes = validate_flow_nodes(data["nodes"] if isinstance(data["nodes"], dict)
                                        else json.loads(data["nodes"]))
        except Exception as exc:
            return jsonify({"error": str(exc)}), 400
        sets.append("nodes=?")
        vals.append(json.dumps(nodes))
    if "name" in data:
        sets.append("name=?")
        vals.append(str(data["name"])[:120])
    if "active" in data:
        sets.append("active=?")
        vals.append(1 if data["active"] else 0)
    if sets:
        vals.append(flow_id)
        x(f"UPDATE flows SET {','.join(sets)} WHERE id=?", vals)
    return jsonify({"ok": True})


@app.delete("/api/admin/flows/<int:flow_id>")
@admin_required
def delete_flow(flow_id):
    x("DELETE FROM flows WHERE id=?", (flow_id,))
    return jsonify({"ok": True})


# ═══════════════════════════ Admin: skills / workflows / reviews / jobs ═══════════════════════════
@app.get("/api/admin/skills")
@admin_required
def admin_skills():
    rows = q("SELECT * FROM skills ORDER BY id")
    for row in rows:
        try:
            row["payload_schema"] = json.loads(row["payload_schema"])
        except Exception:
            row["payload_schema"] = {}
    return jsonify({"skills": rows})


@app.post("/api/admin/skills")
@admin_required
def register_skill():
    data = request.get_json(silent=True) or {}
    name = re.sub(r"[^a-z0-9_]", "_", (data.get("name") or "").strip().lower())[:60]
    if not name:
        return jsonify({"error": "name is required"}), 400
    schema = data.get("payload_schema")
    if isinstance(schema, str):
        try:
            schema = json.loads(schema)
        except Exception:
            return jsonify({"error": "payload_schema must be valid JSON"}), 400
    if not isinstance(schema, dict):
        schema = {"type": "object", "properties": {}, "required": []}
    x("INSERT INTO skills (name,description,payload_schema,requires_ai,active) "
      "VALUES (?,?,?,?,1) ON CONFLICT(name) DO UPDATE SET description=excluded.description, "
      "payload_schema=excluded.payload_schema",
      (name, (data.get("description") or "")[:500], json.dumps(schema),
       1 if data.get("requires_ai") else 0))
    return jsonify({"ok": True, "name": name}), 201


@app.get("/api/admin/workflows")
@admin_required
def admin_workflows():
    rows = q("SELECT * FROM workflows ORDER BY id DESC")
    for row in rows:
        try:
            row["steps"] = json.loads(row["steps"])
        except Exception:
            row["steps"] = []
    return jsonify({"workflows": rows})


def _set_workflow_status(workflow_id, status):
    row = one("SELECT * FROM workflows WHERE id=?", (workflow_id,))
    if not row:
        abort(404)
    x("UPDATE workflows SET status=? WHERE id=?", (status, workflow_id))
    log_automation("workflow", f"Workflow #{workflow_id} ({row['name']}) → {status}", "ok")
    return jsonify({"ok": True, "status": status})


@app.post("/api/admin/workflows/<int:workflow_id>/approve")
@admin_required
def approve_workflow(workflow_id):
    return _set_workflow_status(workflow_id, "active")


@app.post("/api/admin/workflows/<int:workflow_id>/reject")
@admin_required
def reject_workflow(workflow_id):
    return _set_workflow_status(workflow_id, "rejected")


@app.post("/api/admin/workflows/<int:workflow_id>/toggle")
@admin_required
def toggle_workflow(workflow_id):
    row = one("SELECT status FROM workflows WHERE id=?", (workflow_id,))
    if not row:
        abort(404)
    return _set_workflow_status(workflow_id,
                                "inactive" if row["status"] == "active" else "active")


@app.post("/api/admin/workflows/import-dag")
@admin_required
def import_dags():
    folder = os.path.join(ROOT, "backend", "workflows")
    imported = []
    if os.path.isdir(folder):
        for filename in sorted(os.listdir(folder)):
            if not filename.endswith(".json"):
                continue
            try:
                with open(os.path.join(folder, filename), encoding="utf-8") as fh:
                    dag = json.load(fh)
                steps = skills.validate_plan(dag.get("steps") or [])
                key = engine.template_key_for(dag.get("match") or dag.get("name") or filename)
                x("INSERT OR IGNORE INTO workflows (name,template_key,steps,status,created_at) "
                  "VALUES (?,?,?,?,?)",
                  (dag.get("name") or filename, key, json.dumps(steps), "active", now_iso()))
                imported.append(filename)
            except Exception as exc:
                log_automation("workflow", f"DAG import failed for {filename}: {exc}", "error")
    return jsonify({"ok": True, "imported": imported})


@app.get("/api/admin/reviews")
@admin_required
def admin_reviews():
    status = request.args.get("status", "pending")
    if status in ("pending", "approved", "rejected"):
        rows = q("SELECT * FROM reviews WHERE status=? ORDER BY id DESC LIMIT 100", (status,))
    else:
        rows = q("SELECT * FROM reviews ORDER BY id DESC LIMIT 100")
    return jsonify({"reviews": rows})


def _execute_review(review):
    try:
        payload = json.loads(review["payload"] or "{}")
    except Exception:
        payload = {}
    kind = review["kind"]
    if kind == "ai_email":
        return send_or_queue_email(payload.get("to", ""), payload.get("subject", ""),
                                   payload.get("body", ""), payload.get("lead_id"),
                                   bypass_gate=True)
    if kind == "whatsapp":
        return wa_send(int(payload.get("workspace_id") or default_workspace()),
                       payload.get("phone", ""), payload.get("body", ""),
                       confidence=float(review["confidence"]), ai_generated=True,
                       bypass_gate=True)
    return "noted"


@app.post("/api/admin/reviews/<int:review_id>/approve")
@admin_required
def approve_review(review_id):
    review = one("SELECT * FROM reviews WHERE id=?", (review_id,))
    if not review:
        abort(404)
    status = _execute_review(review)
    x("UPDATE reviews SET status='approved', decided_by=? WHERE id=?",
      (session.get("admin_email", "admin"), review_id))
    log_automation("review", f"Review #{review_id} approved → send status: {status}", "ok")
    return jsonify({"ok": True, "send_status": status})


@app.post("/api/admin/reviews/<int:review_id>/reject")
@admin_required
def reject_review(review_id):
    review = one("SELECT * FROM reviews WHERE id=?", (review_id,))
    if not review:
        abort(404)
    x("UPDATE reviews SET status='rejected', decided_by=? WHERE id=?",
      (session.get("admin_email", "admin"), review_id))
    log_automation("review", f"Review #{review_id} rejected", "ok")
    return jsonify({"ok": True})


@app.get("/api/admin/jobs")
@admin_required
def admin_jobs():
    status = request.args.get("status", "").strip()
    sql = "SELECT * FROM jobs"
    args = []
    if status in ("pending", "running", "done", "failed"):
        sql += " WHERE status=?"
        args.append(status)
    sql += " ORDER BY id DESC LIMIT 100"
    rows = q(sql, args)
    for row in rows:
        try:
            row["payload"] = json.loads(row["payload"] or "{}")
        except Exception:
            row["payload"] = {}
    return jsonify({"jobs": rows})


@app.post("/api/admin/jobs/<int:job_id>/retry")
@admin_required
def retry_job(job_id):
    row = one("SELECT * FROM jobs WHERE id=?", (job_id,))
    if not row:
        abort(404)
    x("UPDATE jobs SET status='pending', attempts=0, next_retry_at=?, error=NULL WHERE id=?",
      (now_iso(), job_id))
    return jsonify({"ok": True})


# ═══════════════════════════ Admin: automation ═══════════════════════════
@app.get("/api/admin/automation/log")
@admin_required
def automation_log():
    return jsonify({
        "log": q("SELECT * FROM automation_log ORDER BY id DESC LIMIT 80"),
        "emails": q("SELECT id,ts,to_email,subject,status,error FROM email_queue "
                    "ORDER BY id DESC LIMIT 60"),
        "jobs": q("SELECT id,ts,kind,status,attempts,error FROM jobs ORDER BY id DESC LIMIT 40"),
        "webhook_configured": bool(setting("automation_webhook").strip()),
        "smtp_configured": bool(os.environ.get("SMTP_HOST")),
        "llm_configured": bool(os.environ.get("LLM_API_KEY")),
        "confidence_threshold": confidence_threshold(),
    })


@app.post("/api/admin/automation/test-webhook")
@admin_required
def test_webhook():
    webhook = setting("automation_webhook").strip()
    if not webhook:
        return jsonify({"error": "Set the webhook URL first, then save."}), 400
    payload = {"event": "test.ping", "sent_at": now_iso(),
               "message": "Test event from the AI Automation Services dashboard"}
    result = http_post_json(webhook, payload)
    log_automation("webhook", f"Test POST {webhook[:100]} → "
                              f"{result.get('http_status') or 'error'}",
                   "ok" if result["status"] == "ok" else "error")
    if result["status"] != "ok":
        return jsonify({"error": result.get("error") or "webhook failed"}), 502
    return jsonify({"ok": True, "http_status": result["http_status"]})


@app.get("/api/admin/activity")
@admin_required
def activity():
    return jsonify({"activity": q("SELECT ts,message,lead_id FROM activity "
                                  "ORDER BY id DESC LIMIT 100")})


# ═══════════════════════════ Admin: WhatsApp console ═══════════════════════════
@app.get("/api/admin/whatsapp/overview")
@admin_required
def whatsapp_overview():
    workspaces = [workspace_stats(row) for row in q("SELECT * FROM workspaces ORDER BY id")]
    contacts = q("SELECT * FROM wa_contacts ORDER BY last_seen DESC LIMIT 50")
    messages = q("SELECT * FROM wa_messages ORDER BY id DESC LIMIT 30")
    flows = q("SELECT * FROM flows ORDER BY id")
    for flow in flows:
        try:
            flow["nodes"] = json.loads(flow["nodes"])
        except Exception:
            flow["nodes"] = {}
    last_event = one("SELECT ts FROM wa_messages ORDER BY id DESC LIMIT 1")
    token, phone_id = wa_credentials()
    return jsonify({
        "workspaces": workspaces,
        "contacts": contacts,
        "messages": messages,
        "flows": flows,
        "webhook": {
            "configured": bool(token and phone_id),
            "app_secret_set": bool(os.environ.get("META_APP_SECRET")),
            "verify_token_set": bool(setting("whatsapp_verify_token")),
            "last_event": last_event["ts"] if last_event else None,
        },
        "confidence_threshold": confidence_threshold(),
    })


@app.post("/api/admin/whatsapp/send")
@admin_required
def whatsapp_admin_send():
    data = request.get_json(silent=True) or {}
    phone = re.sub(r"[^\d+]", "", str(data.get("phone") or ""))[:20]
    body = (data.get("body") or "").strip()[:4000]
    if not phone or not body:
        return jsonify({"error": "phone and body are required"}), 400
    workspace_id = int(data.get("workspace_id") or default_workspace())
    if not one("SELECT id FROM workspaces WHERE id=?", (workspace_id,)):
        return jsonify({"error": "workspace not found"}), 404
    status = wa_send(workspace_id, phone, body, confidence=1.0, ai_generated=False)
    return jsonify({"ok": True, "status": status})


@app.get("/api/admin/whatsapp/thread/<int:contact_id>")
@admin_required
def whatsapp_thread(contact_id):
    contact = one("SELECT * FROM wa_contacts WHERE id=?", (contact_id,))
    if not contact:
        abort(404)
    messages = q("SELECT * FROM wa_messages WHERE contact_id=? ORDER BY id DESC LIMIT 200",
                 (contact_id,))
    return jsonify({"contact": contact, "messages": messages})


# ═══════════════════════════ Static hosting ═══════════════════════════
# Only these folders are public. Everything else in the project (database, keys,
# docs, backend source, the separate Next.js app) is never served.
PUBLIC_PREFIXES = ("css/", "js/", "images/", "admin/")


def servable(path):
    normalized = path.replace("\\", "/").lstrip("/").lower()
    if ".." in normalized.split("/"):
        return False
    if not normalized.startswith(PUBLIC_PREFIXES):
        return False
    if any(part.startswith(".") for part in normalized.split("/") if part):
        return False
    if normalized.endswith((".py", ".db", ".sqlite", ".sqlite3", ".log")):
        return False
    return True


@app.after_request
def security_headers(response):
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    return response


@app.get("/")
def index():
    return render_template("home.html", **site_content())


def _page(template, **extra):
    context = site_content()
    context.update(extra)
    return render_template(template, **context)


@app.get("/services")
def services_page():
    return _page("services.html")


@app.get("/services/<slug>")
def service_detail_page(slug):
    content = site_content()
    service = next((s for s in content["services"] if s["slug"] == slug), None)
    if not service:
        abort(404)
    others = [s for s in content["services"] if s["slug"] != slug][:3]
    return render_template("service_detail.html", service=service, others=others, **content)


@app.get("/how-it-works")
def how_it_works_page():
    return _page("how_it_works.html")


@app.get("/solutions")
def solutions_page():
    return _page("solutions.html")


@app.get("/workflow-templates")
@app.get("/templates")
def templates_page():
    return _page("templates.html")


@app.get("/pricing")
def pricing_page():
    return _page("pricing.html", platform_plans=saas.PLATFORM_PLANS,
                 stripe_configured=bool(saas._stripe_key()))


@app.get("/about")
def about_page():
    return _page("about.html")


@app.get("/case-studies")
def case_studies_page():
    return _page("case_studies.html")


@app.get("/faq")
def faq_page():
    return _page("faq.html")


@app.get("/contact")
def contact_page():
    return _page("contact.html")


@app.get("/book")
@app.get("/book-consultation")
def book_page():
    return _page("book.html")


@app.get("/login")
def login_page():
    return _page("login.html")


@app.get("/register")
def register_page():
    return _page("register.html")


@app.get("/accept-invite")
def accept_invite_page():
    return _page("accept_invite.html")


@app.get("/reset-password")
def reset_password_page():
    return _page("reset_password.html")


@app.get("/privacy")
def privacy_page():
    return _page("privacy.html")


@app.get("/terms")
def terms_page():
    return _page("terms.html")


@app.get("/portal")
def portal_page():
    if not session.get("user_id"):
        return redirect("/login?next=/portal")
    return _page("portal.html")


@app.get("/admin")
@app.get("/admin/")
def admin_page():
    return send_from_directory(os.path.join(ROOT, "admin"), "index.html")


@app.get("/sitemap.xml")
def sitemap():
    base = request.url_root.rstrip("/")
    content = site_content()
    paths = ["/", "/services", "/how-it-works", "/solutions", "/workflow-templates",
             "/pricing", "/about", "/case-studies", "/faq", "/contact", "/book",
             "/login", "/register", "/privacy", "/terms"]
    urls = [f"<url><loc>{base}{p}</loc></url>" for p in paths]
    for service in content["services"]:
        urls.append(f"<url><loc>{base}/services/{service['slug']}</loc></url>")
    xml = ('<?xml version="1.0" encoding="UTF-8"?>'
           '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
           + "".join(urls) + "</urlset>")
    return xml, 200, {"Content-Type": "application/xml"}


@app.get("/robots.txt")
def robots():
    return (f"User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /portal\nDisallow: /apps\n"
            f"Disallow: /d/\nDisallow: /r/\nDisallow: /meet/booking/\n"
            f"Disallow: /api/\nSitemap: {request.url_root.rstrip('/')}/sitemap.xml\n",
            200, {"Content-Type": "text/plain"})


@app.get("/<path:path>")
def static_files(path):
    if path.startswith("api/"):
        abort(404)
    if not servable(path):
        abort(404)
    full = os.path.join(ROOT, path)
    if os.path.isfile(full) and os.path.realpath(full).startswith(os.path.realpath(ROOT) + os.sep):
        return send_from_directory(ROOT, path)
    abort(404)


# ═══════════════════════════ Boot ═══════════════════════════
saas.register(app, {
    "root": ROOT, "db_path": DB_PATH, "db": db, "q": q, "one": one, "x": x,
    "now_iso": now_iso, "log_activity": log_activity,
    "log_automation": log_automation, "setting": setting, "set_setting": set_setting,
    "hash_pw": hash_pw, "send_or_queue_email": send_or_queue_email,
    "safe_outbound_url": safe_outbound_url, "enqueue_job": enqueue_job,
    "client_ip": client_ip, "admin_email": ADMIN_EMAIL,
    "job_handlers": JOB_HANDLERS,
})
suite.register(app, {"db": db, "site_content": site_content})
seed()
start_worker()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    app.run(host="0.0.0.0", port=port, debug=False)
