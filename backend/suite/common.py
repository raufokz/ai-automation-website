"""Shared helpers for the workspace suite (apps under /apps/*).

Every app reuses the platform's auth, org scoping, credits, uploads, audit
log and integration store from ``saas``. Nothing here fakes a provider
result: missing credentials surface as ``setup_required`` (HTTP 503).
"""
import base64
import html
import ipaddress
import json
import os
import re
import secrets
import socket
import threading
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from functools import wraps
from html.parser import HTMLParser

from flask import jsonify, request

import saas

q, one, x = saas.q, saas.one, saas.x
now_iso = saas.now_iso
audit = saas.audit
notify = saas.notify
setup_required = saas.setup_required
current_user = saas.current_user
current_org = saas.current_org
membership = saas.membership
debit_credits = saas.debit_credits
credits_available = saas.credits_available
integration_config = saas.integration_config
llm_chat = saas.llm_chat
ai_config = saas.ai_config

WRITE_ROLES = ("owner", "admin", "member", "client")
MANAGE_ROLES = ("owner", "admin")

_executor = ThreadPoolExecutor(max_workers=4, thread_name_prefix="suite")


# ── request helpers ─────────────────────────────────────────────────────────
def err(message, status=400, code=None, **extra):
    payload = {"error": message}
    if code:
        payload["code"] = code
    payload.update(extra)
    return jsonify(payload), status


def body():
    return request.get_json(silent=True) or {}


def s(value, limit=200):
    return str(value if value is not None else "").strip()[:limit]


def as_int(value, default=0, lo=None, hi=None):
    try:
        n = int(float(value))
    except (TypeError, ValueError):
        n = default
    if lo is not None:
        n = max(lo, n)
    if hi is not None:
        n = min(hi, n)
    return n


def as_float(value, default=0.0, lo=None, hi=None):
    try:
        n = float(value)
    except (TypeError, ValueError):
        n = default
    if lo is not None:
        n = max(lo, n)
    if hi is not None:
        n = min(hi, n)
    return n


def jload(raw, default=None):
    if raw in (None, ""):
        return default if default is not None else {}
    try:
        return json.loads(raw)
    except Exception:
        return default if default is not None else {}


def token(n=16):
    return secrets.token_urlsafe(n)


def utcnow():
    return datetime.now(timezone.utc)


def ctx():
    """(user, org, role) for the signed-in member, or (None, None, None)."""
    user = current_user()
    org = current_org() if user else None
    if not user or not org:
        return None, None, None
    m = membership(org["id"], user["id"])
    return user, org, (m["role"] if m else None)


def member_required(write=False, manage=False):
    """Signed-in workspace member; ``write`` excludes viewers, ``manage`` needs owner/admin."""
    def outer(f):
        @wraps(f)
        def wrapper(*args, **kwargs):
            user, org, role = ctx()
            if not user:
                return jsonify({"error": "auth_required", "code": "auth_required"}), 401
            if not role:
                return jsonify({"error": "no_workspace"}), 403
            if manage and role not in MANAGE_ROLES:
                return err("Only workspace owners and admins can do this.", 403,
                           "permission_denied")
            if write and role not in WRITE_ROLES + MANAGE_ROLES:
                return err("Viewers have read-only access.", 403, "permission_denied")
            return f(*args, **kwargs)
        return wrapper
    return outer


def org_members(org_id):
    return q("SELECT u.id, u.name, u.email, m.role FROM memberships m "
             "JOIN users u ON u.id=m.user_id WHERE m.org_id=? ORDER BY u.name, u.email",
             (org_id,))


def is_member(org_id, user_id):
    return bool(user_id) and bool(membership(org_id, user_id))


def guard():
    """CSRF origin check shared by every suite blueprint (same rule as the portal)."""
    return saas.csrf_origin_guard()


def client_ip():
    return (request.headers.get("X-Forwarded-For", request.remote_addr or "?")
            .split(",")[0].strip())


def rate_limited(bucket, limit, window=600):
    return saas.rate_limited(bucket, limit, window)


def allow_upload_size(mb):
    """Raise the 2 MB global body limit for one request (Flask >= 3.1)."""
    try:
        request.max_content_length = int(mb * 1024 * 1024)
    except Exception:
        pass


def run_background(fn, *args, **kwargs):
    def safe():
        try:
            fn(*args, **kwargs)
        except Exception as exc:  # pragma: no cover - logged for operators
            try:
                saas.log_automation("suite", f"{getattr(fn, '__name__', 'task')} crashed: {exc}",
                                    "error")
            except Exception:
                pass
    return _executor.submit(safe)


# ── credits ─────────────────────────────────────────────────────────────────
def ensure_credits(org_id, needed):
    """Return an error response tuple if the workspace cannot afford ``needed``."""
    if credits_available(org_id) < max(1, int(needed)):
        return err("AI credits exhausted. Top up in Billing & credits.", 402,
                   "payment_required")
    return None


def charge(org_id, credits, kind, detail="", tokens=0):
    return debit_credits(org_id, max(1, int(credits)), kind, detail, tokens)


def tokens_to_credits(usage, text=""):
    tokens = int((usage or {}).get("total_tokens") or 0)
    if tokens:
        return max(1, (tokens + 999) // 1000), tokens
    return max(1, len(text or "") // 2500 + 1), 0


def ai_complete(org_id, system, user_text, kind, temperature=0.4, max_tokens=900):
    """LLM call with credit checks. Returns (text, error_response)."""
    cfg = ai_config(org_id)
    if not cfg["api_key"]:
        return None, setup_required(["LLM_API_KEY (Admin → Integrations → OpenAI)"],
                                    "No AI provider is configured, so nothing was generated.")
    blocked = ensure_credits(org_id, 1)
    if blocked:
        return None, blocked
    text, usage, error = llm_chat([{"role": "system", "content": system},
                                   {"role": "user", "content": user_text}],
                                  temperature=temperature, max_tokens=max_tokens, cfg=cfg)
    if not text:
        return None, err("AI provider error: " + (error or "unknown"), 502, "provider_error")
    credits, tokens = tokens_to_credits(usage, text)
    charge(org_id, credits, kind, f"tokens:{tokens}", tokens)
    return text.strip(), None


# ── files ───────────────────────────────────────────────────────────────────
def store_bytes(data, kind, org_id, ext):
    folder = os.path.join(saas.UPLOAD_DIR, kind, str(org_id))
    os.makedirs(folder, exist_ok=True)
    name = secrets.token_hex(12) + ext
    with open(os.path.join(folder, name), "wb") as fh:
        fh.write(data)
    return f"{kind}/{org_id}/{name}"


def new_stored_path(kind, org_id, ext):
    folder = os.path.join(saas.UPLOAD_DIR, kind, str(org_id))
    os.makedirs(folder, exist_ok=True)
    return f"{kind}/{org_id}/{secrets.token_hex(12)}{ext}"


def upload_path(stored):
    return saas.upload_path(stored)


def remove_stored(stored):
    saas.remove_stored(stored)


def save_file(file_storage, kind, org_id, allowed_ext, max_mb):
    if not file_storage or not file_storage.filename:
        return None, "No file supplied."
    original = os.path.basename(file_storage.filename)[:180]
    ext = os.path.splitext(original)[1].lower()
    if ext not in allowed_ext:
        return None, f"File type {ext or '(none)'} is not allowed."
    stored = new_stored_path(kind, org_id, ext)
    path = upload_path(stored)
    file_storage.save(path)
    size = os.path.getsize(path)
    if size > max_mb * 1024 * 1024:
        remove_stored(stored)
        return None, f"File is larger than {max_mb} MB."
    if size == 0:
        remove_stored(stored)
        return None, "File is empty."
    return {"original": original, "stored": stored, "size": size, "ext": ext,
            "mime": file_storage.mimetype or "application/octet-stream"}, None


# ── provider configuration (Admin → Integrations, env fallback) ─────────────
def _cfg(key, field, env=""):
    value = (integration_config(key) or {}).get(field) or (os.environ.get(env) if env else "")
    return (value or "").strip()


def comfy_cfg():
    return {"url": (_cfg("comfyui", "url", "COMFYUI_URL")).rstrip("/"),
            "api_key": _cfg("comfyui", "api_key", "COMFYUI_API_KEY")}


def tts_cfg():
    """ElevenLabs-compatible TTS (VoiceStudio local server or ElevenLabs)."""
    return {"base_url": _cfg("voicestudio", "base_url", "VOICESTUDIO_URL").rstrip("/"),
            "api_key": _cfg("voicestudio", "api_key", "VOICESTUDIO_API_KEY"),
            "model": _cfg("voicestudio", "model_id", "VOICESTUDIO_MODEL")}


def stt_cfg():
    """OpenAI-compatible speech-to-text. Falls back to the OpenAI integration."""
    base = _cfg("speech_to_text", "base_url", "STT_BASE_URL").rstrip("/")
    key = _cfg("speech_to_text", "api_key", "STT_API_KEY")
    model = _cfg("speech_to_text", "model", "STT_MODEL")
    if base:
        return {"base_url": base, "api_key": key, "model": model or "whisper-1",
                "source": "speech_to_text"}
    ai = ai_config()
    if ai["api_key"]:
        return {"base_url": ai["base_url"], "api_key": ai["api_key"],
                "model": model or "whisper-1", "source": "openai"}
    return {"base_url": "", "api_key": "", "model": "", "source": ""}


def dataforseo_cfg():
    return {"login": _cfg("dataforseo", "login", "DATAFORSEO_LOGIN"),
            "password": _cfg("dataforseo", "password", "DATAFORSEO_PASSWORD")}


def admin_url_ok(url):
    """Provider URLs are set by the platform admin; allow http(s) incl. localhost."""
    try:
        parsed = urllib.parse.urlparse(url)
    except Exception:
        return False
    return parsed.scheme in ("http", "https") and bool(parsed.hostname)


def http_call(url, method="GET", headers=None, data=None, timeout=30, max_bytes=60_000_000):
    """Low-level call for admin-configured providers. Returns (status, headers, bytes, error)."""
    if not admin_url_ok(url):
        return 0, {}, b"", "Invalid provider URL."
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, dict(resp.headers), resp.read(max_bytes), ""
    except urllib.error.HTTPError as exc:
        detail = exc.read(2000).decode("utf-8", "replace")
        return exc.code, dict(exc.headers or {}), b"", f"HTTP {exc.code}: {detail[:600]}"
    except Exception as exc:
        return 0, {}, b"", str(exc)[:400]


def http_json(url, method="GET", headers=None, payload=None, timeout=30):
    hdrs = {"Accept": "application/json", **(headers or {})}
    data = None
    if payload is not None:
        data = json.dumps(payload).encode()
        hdrs["Content-Type"] = "application/json"
    status, _h, raw, error = http_call(url, method, hdrs, data, timeout)
    if error:
        return None, error
    try:
        return json.loads(raw.decode("utf-8", "replace") or "null"), ""
    except Exception:
        return None, f"Provider returned non-JSON (HTTP {status})."


def multipart(fields, files):
    """Encode multipart/form-data. files: [(field, filename, mime, bytes)]."""
    boundary = "----suite" + secrets.token_hex(12)
    out = bytearray()
    for name, value in fields:
        out += f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n".encode()
        out += str(value).encode() + b"\r\n"
    for name, filename, mime, content in files:
        safe_name = re.sub(r'[^A-Za-z0-9._-]', "_", filename or "file")[:80]
        out += (f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"; "
                f"filename=\"{safe_name}\"\r\nContent-Type: {mime}\r\n\r\n").encode()
        out += content + b"\r\n"
    out += f"--{boundary}--\r\n".encode()
    return bytes(out), f"multipart/form-data; boundary={boundary}"


# ── public web fetch (SEO crawler) with SSRF protection on every hop ───────
class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


_opener = urllib.request.build_opener(_NoRedirect)
_fallback_opener = None


def _certifi_opener():
    """Windows fills its root store lazily, so OpenSSL can miss roots the OS would trust.
    When certificate verification fails, retry once with Mozilla's bundle (pip install certifi).
    Verification is never switched off."""
    global _fallback_opener
    if _fallback_opener is None:
        try:
            import ssl
            import certifi
            ctx = ssl.create_default_context(cafile=certifi.where())
            _fallback_opener = urllib.request.build_opener(
                _NoRedirect, urllib.request.HTTPSHandler(context=ctx))
        except Exception:
            _fallback_opener = False
    return _fallback_opener or None
UA = "Mozilla/5.0 (compatible; SuiteSEOBot/1.0; +https://example.invalid/bot)"


def public_host_ok(url):
    try:
        parsed = urllib.parse.urlparse(url)
    except Exception:
        return False, "Invalid URL."
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False, "Only http(s) URLs can be fetched."
    host = parsed.hostname.lower()
    local_ok = os.environ.get("ALLOW_LOCAL_WEBHOOKS") == "1"
    try:
        infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80))
    except socket.gaierror:
        return False, "Host could not be resolved."
    for info in infos:
        try:
            ip = ipaddress.ip_address(info[4][0])
        except ValueError:
            return False, "Unresolvable address."
        if (ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved
                or ip.is_multicast or ip.is_unspecified):
            if not (local_ok and ip.is_loopback):
                return False, "Private and local network addresses are blocked."
    return True, ""


def safe_fetch(url, method="GET", timeout=12, max_bytes=3_000_000, max_redirects=5):
    """Fetch a public URL. Returns dict(url, final_url, status, headers, body, redirects, ms, error)."""
    import time as _time
    redirects = []
    current = url
    started = _time.time()
    for _ in range(max_redirects + 1):
        ok, why = public_host_ok(current)
        if not ok:
            return {"url": url, "final_url": current, "status": 0, "headers": {}, "body": b"",
                    "redirects": redirects, "ms": 0, "error": why}
        req = urllib.request.Request(current, method=method, headers={
            "User-Agent": UA, "Accept": "text/html,application/xhtml+xml,*/*;q=0.8",
            "Accept-Language": "en"})
        try:
            try:
                resp = _opener.open(req, timeout=timeout)
            except urllib.error.URLError as exc:
                fallback = ("CERTIFICATE_VERIFY_FAILED" in str(exc.reason)) and _certifi_opener()
                if not fallback:
                    raise
                resp = fallback.open(req, timeout=timeout)
            status, headers = resp.status, {k.lower(): v for k, v in resp.headers.items()}
            data = resp.read(max_bytes) if method != "HEAD" else b""
            resp.close()
        except urllib.error.HTTPError as exc:
            status, headers = exc.code, {k.lower(): v for k, v in (exc.headers or {}).items()}
            data = b""
            if status in (301, 302, 303, 307, 308) and headers.get("location"):
                nxt = urllib.parse.urljoin(current, headers["location"])
                redirects.append({"from": current, "to": nxt, "status": status})
                current = nxt
                continue
            try:
                data = exc.read(max_bytes) if method != "HEAD" else b""
            except Exception:
                data = b""
        except Exception as exc:
            return {"url": url, "final_url": current, "status": 0, "headers": {}, "body": b"",
                    "redirects": redirects, "ms": int((_time.time() - started) * 1000),
                    "error": str(exc)[:200]}
        return {"url": url, "final_url": current, "status": status, "headers": headers,
                "body": data, "redirects": redirects,
                "ms": int((_time.time() - started) * 1000), "error": ""}
    return {"url": url, "final_url": current, "status": 0, "headers": {}, "body": b"",
            "redirects": redirects, "ms": int((_time.time() - started) * 1000),
            "error": "Too many redirects."}


# ── HTML sanitiser for rich text (docs, inbox) ──────────────────────────────
INLINE_TAGS = {"b", "strong", "i", "em", "u", "s", "strike", "del", "code", "a", "br",
               "span", "mark", "sub", "sup"}


class _Sanitizer(HTMLParser):
    def __init__(self, allowed):
        super().__init__(convert_charrefs=True)
        self.allowed = allowed
        self.out = []
        self.stack = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "iframe", "object", "embed", "template"):
            self.skip += 1
            return
        if self.skip or tag not in self.allowed:
            return
        if tag == "br":
            self.out.append("<br>")
            return
        attr_text = ""
        if tag == "a":
            href = dict(attrs).get("href") or ""
            if re.match(r"^(https?:|mailto:|/|#)", href.strip(), re.I):
                attr_text = (f' href="{html.escape(href.strip(), quote=True)}" '
                             'target="_blank" rel="noopener noreferrer nofollow"')
        self.out.append(f"<{tag}{attr_text}>")
        self.stack.append(tag)

    def handle_endtag(self, tag):
        if tag in ("script", "style", "iframe", "object", "embed", "template"):
            self.skip = max(0, self.skip - 1)
            return
        if self.skip or tag not in self.allowed or tag == "br":
            return
        if tag in self.stack:
            while self.stack:
                top = self.stack.pop()
                self.out.append(f"</{top}>")
                if top == tag:
                    break

    def handle_data(self, data):
        if not self.skip:
            self.out.append(html.escape(data, quote=False))

    def result(self):
        while self.stack:
            self.out.append(f"</{self.stack.pop()}>")
        return "".join(self.out)


def sanitize_inline(value, limit=20000):
    parser = _Sanitizer(INLINE_TAGS)
    try:
        parser.feed(str(value or "")[:limit * 2])
        parser.close()
    except Exception:
        return html.escape(str(value or ""))[:limit]
    return parser.result()[:limit]


def strip_tags(value):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", str(value or "")))).strip()


# ── timezones ───────────────────────────────────────────────────────────────
try:
    from zoneinfo import ZoneInfo, available_timezones
    _TZ_OK = True
except Exception:  # pragma: no cover
    ZoneInfo = None
    _TZ_OK = False

_tz_cache = {}
_tz_lock = threading.Lock()


def tz(name):
    name = name or "UTC"
    with _tz_lock:
        if name in _tz_cache:
            return _tz_cache[name]
    zone = timezone.utc
    if _TZ_OK:
        try:
            zone = ZoneInfo(name)
        except Exception:
            zone = timezone.utc
    with _tz_lock:
        _tz_cache[name] = zone
    return zone


def valid_tz(name):
    if not name or not _TZ_OK:
        return False
    try:
        ZoneInfo(name)
        return True
    except Exception:
        return False


def b64(data):
    return base64.b64encode(data).decode()
