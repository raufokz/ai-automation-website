"""SEO — site audit crawler, on-page analysis, keywords and rank tracking (Open-SEO-style).

The crawler is built in: it honours robots.txt, stays on the start host,
blocks private networks on every redirect hop and scores each page against
a fixed list of on-page checks. Keyword research, SERP positions and
backlinks use DataForSEO (the provider Open-SEO uses) when it is configured.
"""
import base64
import csv
import io
import json
import re
import time
import urllib.parse
import urllib.robotparser
from collections import Counter, deque
from html.parser import HTMLParser

from flask import Blueprint, Response, abort, jsonify, request

from . import common as c

bp = Blueprint("suite_seo", __name__)
bp.before_request(c.guard)

SCHEMA = """
CREATE TABLE IF NOT EXISTS seo_projects (
    id INTEGER PRIMARY KEY, org_id INTEGER, domain TEXT, name TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS seo_audits (
    id INTEGER PRIMARY KEY, org_id INTEGER, project_id INTEGER, start_url TEXT,
    max_pages INTEGER DEFAULT 50, status TEXT DEFAULT 'queued', pages_crawled INTEGER DEFAULT 0,
    score INTEGER, summary TEXT DEFAULT '{}', error TEXT DEFAULT '', created_by INTEGER,
    created_at TEXT, finished_at TEXT);
CREATE TABLE IF NOT EXISTS seo_pages (
    id INTEGER PRIMARY KEY, audit_id INTEGER, url TEXT, status_code INTEGER, content_type TEXT,
    title TEXT, meta_description TEXT, h1 TEXT, h1_count INTEGER, h2_count INTEGER,
    word_count INTEGER, load_ms INTEGER, size_bytes INTEGER, canonical TEXT, noindex INTEGER,
    images_total INTEGER, images_missing_alt INTEGER, internal_links INTEGER,
    external_links INTEGER, depth INTEGER, issues TEXT DEFAULT '[]', detail TEXT DEFAULT '{}');
CREATE TABLE IF NOT EXISTS seo_keywords (
    id INTEGER PRIMARY KEY, org_id INTEGER, project_id INTEGER, keyword TEXT,
    location_code INTEGER DEFAULT 2840, language_code TEXT DEFAULT 'en', search_volume INTEGER,
    cpc REAL, competition REAL, difficulty INTEGER, intent TEXT, position INTEGER,
    ranking_url TEXT, last_checked TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS seo_keyword_history (
    id INTEGER PRIMARY KEY, keyword_id INTEGER, position INTEGER, checked_at TEXT);
CREATE INDEX IF NOT EXISTS idx_seo_pages_audit ON seo_pages(audit_id);
"""

ISSUES = {
    "fetch_failed": ("error", "Page could not be fetched"),
    "http_error": ("error", "Page returns a 4xx/5xx status"),
    "not_https": ("error", "Page is served over plain HTTP"),
    "broken_links": ("error", "Page links to broken URLs"),
    "missing_title": ("error", "Missing <title> tag"),
    "title_too_long": ("warning", "Title longer than 60 characters"),
    "title_too_short": ("warning", "Title shorter than 30 characters"),
    "duplicate_title": ("warning", "Title is used on more than one page"),
    "missing_description": ("warning", "Missing meta description"),
    "duplicate_description": ("warning", "Meta description is used on more than one page"),
    "missing_h1": ("warning", "No H1 heading"),
    "img_missing_alt": ("warning", "Images without alt text"),
    "slow_response": ("warning", "Slow server response (over 1.5 s)"),
    "noindex": ("warning", "Page is set to noindex"),
    "missing_viewport": ("warning", "No mobile viewport meta tag"),
    "description_too_long": ("notice", "Meta description longer than 160 characters"),
    "description_too_short": ("notice", "Meta description shorter than 70 characters"),
    "multiple_h1": ("notice", "More than one H1 heading"),
    "low_word_count": ("notice", "Thin content (under 200 words)"),
    "large_page": ("notice", "Large HTML document (over 500 KB)"),
    "missing_canonical": ("notice", "No canonical link"),
    "missing_lang": ("notice", "No lang attribute on <html>"),
    "missing_og": ("notice", "Missing Open Graph tags (og:title / og:description)"),
    "no_structured_data": ("notice", "No structured data (JSON-LD)"),
    "redirect_chain": ("notice", "Reached through a redirect chain (2+ hops)"),
    "long_url": ("notice", "URL longer than 115 characters"),
}
WEIGHTS = {"error": 12, "warning": 5, "notice": 1.5}
BOT_NAME = "SuiteSEOBot"


def summary(org_id, user_id):
    last = c.one("SELECT score, start_url, finished_at FROM seo_audits WHERE org_id=? AND "
                 "status='completed' ORDER BY id DESC LIMIT 1", (org_id,))
    kws = c.one("SELECT COUNT(*) AS n FROM seo_keywords WHERE org_id=?", (org_id,))["n"]
    return {"seo": {"last_score": last["score"] if last else None,
                    "last_url": last["start_url"] if last else None, "keywords": kws}}


def on_boot():
    c.x("UPDATE seo_audits SET status='failed', error='Interrupted by a server restart.' "
        "WHERE status IN ('queued','running')")


# ── HTML parsing ────────────────────────────────────────────────────────────
class PageParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title, self.in_title = "", False
        self.lang = ""
        self.meta = {}
        self.canonical = ""
        self.links = []
        self.h1, self.h2 = [], 0
        self._heading = None
        self._heading_text = ""
        self.images = 0
        self.images_no_alt = 0
        self.jsonld = 0
        self._skip = 0
        self._jsonld_open = False
        self.text = []

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or "") for k, v in attrs}
        if tag == "html":
            self.lang = a.get("lang", "")
        elif tag == "title":
            self.in_title = True
        elif tag == "meta":
            key = (a.get("name") or a.get("property") or a.get("http-equiv") or "").lower()
            if key:
                self.meta[key] = a.get("content", "")
        elif tag == "link" and "canonical" in a.get("rel", "").lower().split():
            self.canonical = a.get("href", "")
        elif tag == "a" and a.get("href"):
            self.links.append((a["href"], a.get("rel", "").lower()))
        elif tag == "img":
            self.images += 1
            if "alt" not in a:  # alt="" is valid for decorative images
                self.images_no_alt += 1
        elif tag in ("h1", "h2"):
            if tag == "h2":
                self.h2 += 1
            self._heading, self._heading_text = tag, ""
        elif tag == "script":
            if "ld+json" in a.get("type", "").lower():
                self.jsonld += 1
            self._skip += 1
        elif tag in ("style", "noscript", "template", "svg"):
            self._skip += 1

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False
        elif tag in ("script", "style", "noscript", "template", "svg"):
            self._skip = max(0, self._skip - 1)
        elif tag == "h1" and self._heading == "h1":
            self.h1.append(re.sub(r"\s+", " ", self._heading_text).strip()[:200])
            self._heading = None
        elif tag == "h2":
            self._heading = None

    def handle_data(self, data):
        if self.in_title:
            self.title += data
        if self._heading:
            self._heading_text += data
        if not self._skip:
            self.text.append(data)


def _norm(url):
    parsed = urllib.parse.urlsplit(url)
    path = parsed.path or "/"
    return urllib.parse.urlunsplit((parsed.scheme.lower(), parsed.netloc.lower(), path,
                                    parsed.query, ""))


def _host_key(url):
    host = (urllib.parse.urlsplit(url).hostname or "").lower()
    return host[4:] if host.startswith("www.") else host


def analyze(fetched, start_host=None):
    """Turn a safe_fetch result into a page record with issue codes."""
    url = fetched["final_url"] or fetched["url"]
    page = {"url": fetched["url"], "final_url": url, "status_code": fetched["status"],
            "content_type": fetched["headers"].get("content-type", ""),
            "load_ms": fetched["ms"], "size_bytes": len(fetched["body"] or b""),
            "title": "", "meta_description": "", "h1": "", "h1_count": 0, "h2_count": 0,
            "word_count": 0, "canonical": "", "noindex": 0, "images_total": 0,
            "images_missing_alt": 0, "internal_links": 0, "external_links": 0,
            "issues": [], "detail": {"redirects": fetched["redirects"], "links": [],
                                     "error": fetched["error"]}}
    issues = page["issues"]
    if fetched["error"] or not fetched["status"]:
        issues.append("fetch_failed")
        return page
    if fetched["status"] >= 400:
        issues.append("http_error")
    if url.startswith("http://"):
        issues.append("not_https")
    if len(fetched["redirects"]) >= 2:
        issues.append("redirect_chain")
    if len(url) > 115:
        issues.append("long_url")
    if "html" not in page["content_type"].lower() or fetched["status"] >= 400:
        return page
    charset = "utf-8"
    m = re.search(r"charset=([\w-]+)", page["content_type"], re.I)
    if m:
        charset = m.group(1)
    try:
        markup = fetched["body"].decode(charset, "replace")
    except LookupError:
        markup = fetched["body"].decode("utf-8", "replace")
    parser = PageParser()
    try:
        parser.feed(markup)
        parser.close()
    except Exception:
        pass
    title = re.sub(r"\s+", " ", parser.title).strip()
    desc = re.sub(r"\s+", " ", parser.meta.get("description", "")).strip()
    words = len(re.findall(r"\w+", " ".join(parser.text)))
    robots = (parser.meta.get("robots", "") + " " +
              fetched["headers"].get("x-robots-tag", "")).lower()
    host = start_host or _host_key(url)
    internal, external = [], []
    for href, rel in parser.links:
        href = href.strip()
        if href.startswith(("#", "mailto:", "tel:", "javascript:", "data:")):
            continue
        absolute = urllib.parse.urljoin(url, href)
        if not absolute.startswith(("http://", "https://")):
            continue
        absolute = _norm(absolute)
        (internal if _host_key(absolute) == host else external).append(
            {"url": absolute, "nofollow": "nofollow" in rel})
    page.update({"title": title[:500], "meta_description": desc[:1000],
                 "h1": parser.h1[0] if parser.h1 else "", "h1_count": len(parser.h1),
                 "h2_count": parser.h2, "word_count": words,
                 "canonical": urllib.parse.urljoin(url, parser.canonical) if parser.canonical else "",
                 "noindex": 1 if "noindex" in robots else 0, "images_total": parser.images,
                 "images_missing_alt": parser.images_no_alt,
                 "internal_links": len(internal), "external_links": len(external)})
    page["detail"]["internal"] = [l["url"] for l in internal][:500]
    page["detail"]["external"] = [l["url"] for l in external][:200]
    page["detail"]["og"] = {k: parser.meta.get(k, "") for k in
                            ("og:title", "og:description", "og:image", "twitter:card")}
    page["detail"]["lang"] = parser.lang
    page["detail"]["jsonld"] = parser.jsonld
    if not title:
        issues.append("missing_title")
    elif len(title) > 60:
        issues.append("title_too_long")
    elif len(title) < 30:
        issues.append("title_too_short")
    if not desc:
        issues.append("missing_description")
    elif len(desc) > 160:
        issues.append("description_too_long")
    elif len(desc) < 70:
        issues.append("description_too_short")
    if not parser.h1:
        issues.append("missing_h1")
    elif len(parser.h1) > 1:
        issues.append("multiple_h1")
    if parser.images_no_alt:
        issues.append("img_missing_alt")
    if words < 200:
        issues.append("low_word_count")
    if fetched["ms"] > 1500:
        issues.append("slow_response")
    if page["size_bytes"] > 500_000:
        issues.append("large_page")
    if page["noindex"]:
        issues.append("noindex")
    if not parser.canonical:
        issues.append("missing_canonical")
    if "viewport" not in parser.meta:
        issues.append("missing_viewport")
    if not parser.lang:
        issues.append("missing_lang")
    if not (parser.meta.get("og:title") and parser.meta.get("og:description")):
        issues.append("missing_og")
    if not parser.jsonld:
        issues.append("no_structured_data")
    return page


def score_pages(pages):
    total = max(1, len(pages))
    counts = Counter(code for p in pages for code in set(p["issues"]))
    penalty = sum(WEIGHTS[ISSUES[code][0]] * (0.4 + 0.6 * n / total)
                  for code, n in counts.items() if code in ISSUES)
    return max(0, min(100, round(100 - penalty))), counts


# ── crawler ─────────────────────────────────────────────────────────────────
def _robots_for(start):
    parts = urllib.parse.urlsplit(start)
    robots_url = f"{parts.scheme}://{parts.netloc}/robots.txt"
    fetched = c.safe_fetch(robots_url, timeout=8, max_bytes=500_000)
    rp = urllib.robotparser.RobotFileParser()
    sitemaps = []
    if fetched["status"] == 200 and fetched["body"]:
        lines = fetched["body"].decode("utf-8", "replace").splitlines()
        rp.parse(lines)
        sitemaps = [l.split(":", 1)[1].strip() for l in lines
                    if l.lower().startswith("sitemap:")][:5]
        return rp, True, sitemaps
    rp.parse([])
    return rp, False, sitemaps


def run_audit(audit_id):
    audit = c.one("SELECT * FROM seo_audits WHERE id=?", (audit_id,))
    if not audit:
        return
    c.x("UPDATE seo_audits SET status='running' WHERE id=?", (audit_id,))
    try:
        start = _norm(audit["start_url"])
        host = _host_key(start)
        rp, has_robots, sitemaps = _robots_for(start)
        sitemap_ok = False
        candidates = sitemaps or [urllib.parse.urljoin(start, "/sitemap.xml")]
        for sm in candidates[:2]:
            res = c.safe_fetch(sm, timeout=8, max_bytes=200_000)
            if res["status"] == 200 and (b"<urlset" in res["body"] or
                                         b"<sitemapindex" in res["body"]):
                sitemap_ok = True
                break
        queue, seen, pages = deque([(start, 0)]), {start}, []
        blocked = []
        while queue and len(pages) < audit["max_pages"]:
            url, depth = queue.popleft()
            if has_robots and not rp.can_fetch(BOT_NAME, url):
                blocked.append(url)
                continue
            fetched = c.safe_fetch(url)
            page = analyze(fetched, host)
            page["depth"] = depth
            pages.append(page)
            final = _norm(page["final_url"])
            if final != url:
                seen.add(final)
            for link in page["detail"].get("internal", []):
                if link not in seen and len(seen) < audit["max_pages"] * 6:
                    if re.search(r"\.(jpg|jpeg|png|gif|webp|svg|pdf|zip|mp4|mp3|css|js|ico|xml)$",
                                 urllib.parse.urlsplit(link).path, re.I):
                        continue
                    seen.add(link)
                    queue.append((link, depth + 1))
            if len(pages) % 3 == 0:
                c.x("UPDATE seo_audits SET pages_crawled=? WHERE id=?", (len(pages), audit_id))
            time.sleep(0.15)
        # broken internal links from crawl results
        status_by_url = {}
        for p in pages:
            status_by_url[_norm(p["url"])] = p["status_code"]
            status_by_url[_norm(p["final_url"])] = p["status_code"]
        # check a sample of external links
        externals = []
        for p in pages:
            for link in p["detail"].get("external", []):
                if link not in externals:
                    externals.append(link)
        ext_status = {}
        for link in externals[:40]:
            res = c.safe_fetch(link, method="HEAD", timeout=6, max_bytes=0)
            if res["status"] in (403, 405, 501) or res["status"] == 0 and not res["error"]:
                res = c.safe_fetch(link, timeout=6, max_bytes=20_000)
            ext_status[link] = res["status"]
        for p in pages:
            broken = [u for u in p["detail"].get("internal", [])
                      if u in status_by_url and (status_by_url[u] >= 400 or status_by_url[u] == 0)]
            broken += [u for u in p["detail"].get("external", [])
                       if u in ext_status and (ext_status[u] >= 400 or ext_status[u] == 0)]
            if broken:
                p["issues"].append("broken_links")
                p["detail"]["broken"] = broken[:50]
        # duplicates
        titles = Counter(p["title"] for p in pages if p["title"])
        descs = Counter(p["meta_description"] for p in pages if p["meta_description"])
        for p in pages:
            if p["title"] and titles[p["title"]] > 1:
                p["issues"].append("duplicate_title")
            if p["meta_description"] and descs[p["meta_description"]] > 1:
                p["issues"].append("duplicate_description")
        score, counts = score_pages(pages)
        for p in pages:
            detail = {k: v for k, v in p["detail"].items() if k not in ("internal", "external")}
            detail["internal_sample"] = p["detail"].get("internal", [])[:30]
            c.x("INSERT INTO seo_pages (audit_id,url,status_code,content_type,title,"
                "meta_description,h1,h1_count,h2_count,word_count,load_ms,size_bytes,canonical,"
                "noindex,images_total,images_missing_alt,internal_links,external_links,depth,"
                "issues,detail) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (audit_id, p["url"], p["status_code"], p["content_type"][:100], p["title"],
                 p["meta_description"], p["h1"], p["h1_count"], p["h2_count"], p["word_count"],
                 p["load_ms"], p["size_bytes"], p["canonical"], p["noindex"], p["images_total"],
                 p["images_missing_alt"], p["internal_links"], p["external_links"], p["depth"],
                 json.dumps(sorted(set(p["issues"]))), json.dumps(detail)))
        statuses = Counter(str(p["status_code"] or "failed") for p in pages)
        summary_data = {
            "issues": {code: n for code, n in counts.items()},
            "statuses": statuses, "robots_txt": has_robots, "sitemap": sitemap_ok,
            "https": start.startswith("https://"), "blocked_by_robots": blocked[:50],
            "avg_load_ms": round(sum(p["load_ms"] for p in pages) / max(1, len(pages))),
            "avg_words": round(sum(p["word_count"] for p in pages) / max(1, len(pages))),
            "external_checked": len(ext_status),
        }
        c.x("UPDATE seo_audits SET status='completed', pages_crawled=?, score=?, summary=?, "
            "finished_at=? WHERE id=?", (len(pages), score, json.dumps(summary_data),
                                         c.now_iso(), audit_id))
    except Exception as exc:
        c.x("UPDATE seo_audits SET status='failed', error=?, finished_at=? WHERE id=?",
            (str(exc)[:1000], c.now_iso(), audit_id))


def _clean_start_url(value):
    url = c.s(value, 500)
    if not url:
        return None
    if not re.match(r"^https?://", url, re.I):
        url = "https://" + url
    try:
        parsed = urllib.parse.urlsplit(url)
        hostname = parsed.hostname
    except ValueError:
        return None
    if not hostname or "." not in hostname and hostname != "localhost":
        return None
    return _norm(url)


# ═══════════════════════════ API ═══════════════════════════
@bp.get("/api/apps/seo/state")
@c.member_required()
def state():
    _, org, _ = c.ctx()
    projects = c.q("SELECT p.*, (SELECT score FROM seo_audits a WHERE a.project_id=p.id AND "
                   "a.status='completed' ORDER BY a.id DESC LIMIT 1) AS last_score, "
                   "(SELECT COUNT(*) FROM seo_keywords k WHERE k.project_id=p.id) AS keywords "
                   "FROM seo_projects p WHERE p.org_id=? ORDER BY p.name", (org["id"],))
    return jsonify({"projects": projects, "dataforseo": bool(c.dataforseo_cfg()["login"]),
                    "ai": bool(c.ai_config()["api_key"]),
                    "issues": {k: {"severity": v[0], "label": v[1]} for k, v in ISSUES.items()},
                    "credits": c.credits_available(org["id"])})


@bp.post("/api/apps/seo/projects")
@c.member_required(write=True)
def create_project():
    _, org, _ = c.ctx()
    data = c.body()
    url = _clean_start_url(data.get("domain"))
    if not url:
        return c.err("Enter a valid domain, for example example.com.")
    domain = urllib.parse.urlsplit(url).hostname
    if c.one("SELECT id FROM seo_projects WHERE org_id=? AND domain=?", (org["id"], domain)):
        return c.err("This domain is already a project.")
    pid = c.x("INSERT INTO seo_projects (org_id,domain,name,created_at) VALUES (?,?,?,?)",
              (org["id"], domain, c.s(data.get("name"), 80) or domain, c.now_iso()))
    return jsonify({"ok": True, "id": pid}), 201


@bp.delete("/api/apps/seo/projects/<int:pid>")
@c.member_required(write=True)
def delete_project(pid):
    _, org, _ = c.ctx()
    if not c.one("SELECT id FROM seo_projects WHERE id=? AND org_id=?", (pid, org["id"])):
        abort(404)
    for a in c.q("SELECT id FROM seo_audits WHERE project_id=?", (pid,)):
        c.x("DELETE FROM seo_pages WHERE audit_id=?", (a["id"],))
    c.x("DELETE FROM seo_audits WHERE project_id=?", (pid,))
    c.x("DELETE FROM seo_keyword_history WHERE keyword_id IN (SELECT id FROM seo_keywords WHERE "
        "project_id=?)", (pid,))
    c.x("DELETE FROM seo_keywords WHERE project_id=?", (pid,))
    c.x("DELETE FROM seo_projects WHERE id=?", (pid,))
    return jsonify({"ok": True})


@bp.post("/api/apps/seo/audits")
@c.member_required(write=True)
def start_audit():
    user, org, _ = c.ctx()
    data = c.body()
    pid = c.as_int(data.get("project_id"), 0) or None
    project = c.one("SELECT * FROM seo_projects WHERE id=? AND org_id=?", (pid, org["id"])) \
        if pid else None
    url = _clean_start_url(data.get("url") or (f"https://{project['domain']}/" if project else ""))
    if not url:
        return c.err("Enter the URL to audit.")
    ok, why = c.public_host_ok(url)
    if not ok:
        return c.err(why)
    if c.one("SELECT COUNT(*) AS n FROM seo_audits WHERE org_id=? AND status IN "
             "('queued','running')", (org["id"],))["n"] >= 2:
        return c.err("Two audits are already running. Wait for one to finish.", 429)
    max_pages = c.as_int(data.get("max_pages"), 50, 1, 200)
    aid = c.x("INSERT INTO seo_audits (org_id,project_id,start_url,max_pages,status,created_by,"
              "created_at) VALUES (?,?,?,?,'queued',?,?)",
              (org["id"], project["id"] if project else None, url, max_pages, user["id"],
               c.now_iso()))
    c.run_background(run_audit, aid)
    return jsonify({"ok": True, "id": aid, "status": "queued"}), 202


@bp.get("/api/apps/seo/audits")
@c.member_required()
def list_audits():
    _, org, _ = c.ctx()
    sql = ("SELECT id,project_id,start_url,max_pages,status,pages_crawled,score,error,created_at,"
           "finished_at FROM seo_audits WHERE org_id=?")
    args = [org["id"]]
    if request.args.get("project_id"):
        sql += " AND project_id=?"
        args.append(c.as_int(request.args["project_id"]))
    return jsonify({"audits": c.q(sql + " ORDER BY id DESC LIMIT 100", args)})


@bp.get("/api/apps/seo/audits/<int:aid>")
@c.member_required()
def get_audit(aid):
    _, org, _ = c.ctx()
    audit = c.one("SELECT * FROM seo_audits WHERE id=? AND org_id=?", (aid, org["id"]))
    if not audit:
        abort(404)
    audit["summary"] = c.jload(audit["summary"], {})
    groups = []
    for code, n in sorted(audit["summary"].get("issues", {}).items(),
                          key=lambda kv: (["error", "warning", "notice"].index(
                              ISSUES.get(kv[0], ("notice",))[0]), -kv[1])):
        sev, label = ISSUES.get(code, ("notice", code))
        groups.append({"code": code, "severity": sev, "label": label, "pages": n})
    return jsonify({"audit": audit, "groups": groups})


@bp.get("/api/apps/seo/audits/<int:aid>/pages")
@c.member_required()
def audit_pages(aid):
    _, org, _ = c.ctx()
    if not c.one("SELECT id FROM seo_audits WHERE id=? AND org_id=?", (aid, org["id"])):
        abort(404)
    rows = c.q("SELECT * FROM seo_pages WHERE audit_id=? ORDER BY depth, id", (aid,))
    issue = c.s(request.args.get("issue"), 40)
    out = []
    for r in rows:
        r["issues"] = c.jload(r["issues"], [])
        r["detail"] = c.jload(r["detail"], {})
        if issue and issue not in r["issues"]:
            continue
        out.append(r)
    return jsonify({"pages": out})


@bp.get("/api/apps/seo/audits/<int:aid>/export.csv")
@c.member_required()
def audit_csv(aid):
    _, org, _ = c.ctx()
    audit = c.one("SELECT * FROM seo_audits WHERE id=? AND org_id=?", (aid, org["id"]))
    if not audit:
        abort(404)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["URL", "Status", "Title", "Title length", "Meta description", "H1", "H1 count",
                "Words", "Load ms", "Size bytes", "Canonical", "Noindex", "Images", "Missing alt",
                "Internal links", "External links", "Depth", "Issues"])
    for r in c.q("SELECT * FROM seo_pages WHERE audit_id=? ORDER BY depth, id", (aid,)):
        w.writerow([r["url"], r["status_code"], r["title"], len(r["title"] or ""),
                    r["meta_description"], r["h1"], r["h1_count"], r["word_count"], r["load_ms"],
                    r["size_bytes"], r["canonical"], r["noindex"], r["images_total"],
                    r["images_missing_alt"], r["internal_links"], r["external_links"], r["depth"],
                    "; ".join(ISSUES.get(code, ("", code))[1] for code in c.jload(r["issues"], []))])
    host = urllib.parse.urlsplit(audit["start_url"]).hostname or "site"
    return Response(buf.getvalue(), mimetype="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="seo-audit-{host}-{aid}.csv"'})


@bp.delete("/api/apps/seo/audits/<int:aid>")
@c.member_required(write=True)
def delete_audit(aid):
    _, org, _ = c.ctx()
    audit = c.one("SELECT status FROM seo_audits WHERE id=? AND org_id=?", (aid, org["id"]))
    if not audit:
        abort(404)
    if audit["status"] in ("queued", "running"):
        return c.err("Wait for the audit to finish.")
    c.x("DELETE FROM seo_pages WHERE audit_id=?", (aid,))
    c.x("DELETE FROM seo_audits WHERE id=?", (aid,))
    return jsonify({"ok": True})


@bp.post("/api/apps/seo/analyze")
@c.member_required(write=True)
def analyze_one():
    if c.rate_limited("seo-analyze", 30, 600):
        return c.err("Too many checks. Try again in a few minutes.", 429)
    url = _clean_start_url(c.body().get("url"))
    if not url:
        return c.err("Enter a URL.")
    fetched = c.safe_fetch(url)
    if fetched["error"] and not fetched["status"]:
        return c.err("Could not fetch the page: " + fetched["error"], 422)
    page = analyze(fetched)
    score, _ = score_pages([page])
    page["detail"].pop("internal", None)
    page["detail"].pop("external", None)
    page["issue_list"] = [{"code": code, "severity": ISSUES[code][0], "label": ISSUES[code][1]}
                          for code in page["issues"] if code in ISSUES]
    page["score"] = score
    return jsonify({"page": page})


@bp.post("/api/apps/seo/ai-meta")
@c.member_required(write=True)
def ai_meta():
    _, org, _ = c.ctx()
    data = c.body()
    context = (f"URL: {c.s(data.get('url'), 300)}\nCurrent title: {c.s(data.get('title'), 300)}\n"
               f"Current description: {c.s(data.get('description'), 500)}\n"
               f"H1: {c.s(data.get('h1'), 300)}\nTarget keyword: {c.s(data.get('keyword'), 100)}")
    text, error = c.ai_complete(
        org["id"], "You are an SEO copywriter. Suggest 3 title tags (50-60 characters) and 3 meta "
                   "descriptions (140-155 characters) for the page. Return JSON only: "
                   '{"titles": [...], "descriptions": [...]}', context, "seo.meta", 0.6, 600)
    if error:
        return error
    match = re.search(r"\{.*\}", text, re.S)
    try:
        parsed = json.loads(match.group(0)) if match else {}
    except Exception:
        parsed = {}
    return jsonify({"ok": True, "titles": parsed.get("titles", [])[:5],
                    "descriptions": parsed.get("descriptions", [])[:5], "raw": text if not parsed else ""})


# ── DataForSEO: keywords, rankings, backlinks ──────────────────────────────
def dfs_call(path, payload=None, method="POST"):
    cfg = c.dataforseo_cfg()
    if not cfg["login"] or not cfg["password"]:
        return None, "DataForSEO is not configured."
    auth = base64.b64encode(f"{cfg['login']}:{cfg['password']}".encode()).decode()
    data, error = c.http_json("https://api.dataforseo.com" + path, method,
                              {"Authorization": "Basic " + auth}, payload, timeout=90)
    if error:
        return None, error
    if not isinstance(data, dict) or data.get("status_code") != 20000:
        return None, f"DataForSEO: {(data or {}).get('status_message', 'unexpected response')}"
    tasks = data.get("tasks") or []
    if tasks and tasks[0].get("status_code") not in (20000, None):
        return None, f"DataForSEO: {tasks[0].get('status_message')}"
    return data, ""


def _dfs_required():
    return c.setup_required(["DataForSEO login + password (Admin → Integrations → DataForSEO)"],
                            "Keyword data, rankings and backlinks come from DataForSEO, which is "
                            "not configured.")


def _first_result(data):
    try:
        return (data["tasks"][0]["result"] or [None])[0] or {}
    except Exception:
        return {}


def _kw_item(item):
    info = item.get("keyword_info") or {}
    props = item.get("keyword_properties") or {}
    intent = (item.get("search_intent_info") or {}).get("main_intent")
    return {"keyword": item.get("keyword"), "search_volume": info.get("search_volume"),
            "cpc": info.get("cpc"), "competition": info.get("competition"),
            "competition_level": info.get("competition_level"),
            "difficulty": props.get("keyword_difficulty"), "intent": intent,
            "trend": [m.get("search_volume") for m in (info.get("monthly_searches") or [])[:12]][::-1]}


@bp.post("/api/apps/seo/keywords/ideas")
@c.member_required(write=True)
def keyword_ideas():
    _, org, _ = c.ctx()
    if not c.dataforseo_cfg()["login"]:
        return _dfs_required()
    data = c.body()
    seed = c.s(data.get("keyword"), 100)
    if not seed:
        return c.err("Enter a seed keyword.")
    blocked = c.ensure_credits(org["id"], 2)
    if blocked:
        return blocked
    loc = c.as_int(data.get("location_code"), 2840)
    lang = re.sub(r"[^a-z-]", "", c.s(data.get("language_code"), 8).lower()) or "en"
    limit = c.as_int(data.get("limit"), 50, 10, 200)
    task = {"keywords": [seed], "location_code": loc, "language_code": lang, "limit": limit}
    result, error = dfs_call("/v3/dataforseo_labs/google/keyword_ideas/live", [task])
    items = (_first_result(result).get("items") or []) if result else []
    if not items:
        result, error2 = dfs_call("/v3/dataforseo_labs/google/keyword_suggestions/live",
                                  [{"keyword": seed, "location_code": loc, "language_code": lang,
                                    "limit": limit}])
        items = (_first_result(result).get("items") or []) if result else []
        error = error or error2
    if not items and error:
        return c.err(error, 502, "provider_error")
    c.charge(org["id"], 2, "seo.keyword_ideas", seed)
    return jsonify({"ok": True, "items": [_kw_item(i) for i in items]})


@bp.get("/api/apps/seo/keywords")
@c.member_required()
def tracked_keywords():
    _, org, _ = c.ctx()
    pid = c.as_int(request.args.get("project_id"), 0)
    rows = c.q("SELECT * FROM seo_keywords WHERE org_id=? AND project_id=? ORDER BY keyword",
               (org["id"], pid))
    for r in rows:
        r["history"] = c.q("SELECT position, checked_at FROM seo_keyword_history WHERE "
                           "keyword_id=? ORDER BY id DESC LIMIT 20", (r["id"],))[::-1]
    return jsonify({"keywords": rows})


@bp.post("/api/apps/seo/keywords")
@c.member_required(write=True)
def track_keywords():
    _, org, _ = c.ctx()
    data = c.body()
    pid = c.as_int(data.get("project_id"), 0)
    if not c.one("SELECT id FROM seo_projects WHERE id=? AND org_id=?", (pid, org["id"])):
        return c.err("Choose a project (domain) first.")
    loc = c.as_int(data.get("location_code"), 2840)
    lang = re.sub(r"[^a-z-]", "", c.s(data.get("language_code"), 8).lower()) or "en"
    items = data.get("items") or [{"keyword": k} for k in re.split(
        r"[\n,]", c.s(data.get("keywords"), 5000)) if k.strip()]
    added = 0
    for item in items[:100]:
        kw = c.s(item.get("keyword"), 100).lower()
        if not kw or c.one("SELECT id FROM seo_keywords WHERE project_id=? AND keyword=? AND "
                           "location_code=?", (pid, kw, loc)):
            continue
        c.x("INSERT INTO seo_keywords (org_id,project_id,keyword,location_code,language_code,"
            "search_volume,cpc,competition,difficulty,intent,created_at) VALUES "
            "(?,?,?,?,?,?,?,?,?,?,?)",
            (org["id"], pid, kw, loc, lang, item.get("search_volume"), item.get("cpc"),
             item.get("competition"), item.get("difficulty"), c.s(item.get("intent"), 20),
             c.now_iso()))
        added += 1
    return jsonify({"ok": True, "added": added}), 201


@bp.delete("/api/apps/seo/keywords/<int:kid>")
@c.member_required(write=True)
def untrack_keyword(kid):
    _, org, _ = c.ctx()
    c.x("DELETE FROM seo_keyword_history WHERE keyword_id IN (SELECT id FROM seo_keywords WHERE "
        "id=? AND org_id=?)", (kid, org["id"]))
    c.x("DELETE FROM seo_keywords WHERE id=? AND org_id=?", (kid, org["id"]))
    return jsonify({"ok": True})


@bp.post("/api/apps/seo/keywords/check")
@c.member_required(write=True)
def check_rankings():
    _, org, _ = c.ctx()
    if not c.dataforseo_cfg()["login"]:
        return _dfs_required()
    pid = c.as_int(c.body().get("project_id"), 0)
    project = c.one("SELECT * FROM seo_projects WHERE id=? AND org_id=?", (pid, org["id"]))
    if not project:
        abort(404)
    keywords = c.q("SELECT * FROM seo_keywords WHERE project_id=? ORDER BY last_checked "
                   "IS NOT NULL, last_checked LIMIT 20", (pid,))
    if not keywords:
        return c.err("Track some keywords first.")
    blocked = c.ensure_credits(org["id"], len(keywords))
    if blocked:
        return blocked
    domain = project["domain"].lower()
    domain_key = domain[4:] if domain.startswith("www.") else domain
    checked, errors = 0, []
    for kw in keywords:
        data, error = dfs_call("/v3/serp/google/organic/live/regular",
                               [{"keyword": kw["keyword"], "location_code": kw["location_code"],
                                 "language_code": kw["language_code"], "depth": 100}])
        if error:
            errors.append(f"{kw['keyword']}: {error}")
            continue
        position, url = None, ""
        for item in _first_result(data).get("items") or []:
            if item.get("type") != "organic":
                continue
            host = (item.get("domain") or "").lower()
            host = host[4:] if host.startswith("www.") else host
            if host == domain_key or host.endswith("." + domain_key):
                position, url = item.get("rank_group") or item.get("rank_absolute"), item.get("url", "")
                break
        now = c.now_iso()
        c.x("UPDATE seo_keywords SET position=?, ranking_url=?, last_checked=? WHERE id=?",
            (position, url, now, kw["id"]))
        c.x("INSERT INTO seo_keyword_history (keyword_id,position,checked_at) VALUES (?,?,?)",
            (kw["id"], position, now))
        checked += 1
    if checked:
        c.charge(org["id"], checked, "seo.rank_check", f"{checked} keyword(s)")
    return jsonify({"ok": True, "checked": checked, "errors": errors[:5]})


@bp.post("/api/apps/seo/backlinks")
@c.member_required(write=True)
def backlinks():
    _, org, _ = c.ctx()
    if not c.dataforseo_cfg()["login"]:
        return _dfs_required()
    url = _clean_start_url(c.body().get("domain"))
    if not url:
        return c.err("Enter a domain.")
    blocked = c.ensure_credits(org["id"], 2)
    if blocked:
        return blocked
    domain = urllib.parse.urlsplit(url).hostname
    data, error = dfs_call("/v3/backlinks/summary/live",
                           [{"target": domain, "include_subdomains": True}])
    if error:
        return c.err(error, 502, "provider_error")
    res = _first_result(data)
    refs, _e = dfs_call("/v3/backlinks/referring_domains/live",
                        [{"target": domain, "limit": 20, "order_by": ["rank,desc"]}])
    c.charge(org["id"], 2, "seo.backlinks", domain)
    keys = ("rank", "backlinks", "referring_domains", "referring_main_domains", "referring_ips",
            "broken_backlinks", "broken_pages", "referring_domains_nofollow", "first_seen",
            "crawled_pages", "external_links_count")
    return jsonify({"ok": True, "domain": domain, "summary": {k: res.get(k) for k in keys},
                    "referring": [{"domain": i.get("domain"), "rank": i.get("rank"),
                                   "backlinks": i.get("backlinks")}
                                  for i in (_first_result(refs).get("items") or [])] if refs else []})
