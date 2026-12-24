"""
LLM adapter — OpenAI-compatible chat completions over urllib (stdlib only).

If LLM_API_KEY is not configured (or the call fails), every function falls back
to a deterministic rule-based implementation with confidence 0.5. That is
deliberate: 0.5 < the default 0.75 gate, so AI sends go to human review instead
of being auto-delivered. Honest behaviour beats fake intelligence.
"""
import json
import os
import re
import socket
import ipaddress
from urllib.parse import urlparse
import urllib.request


class LLMError(Exception):
    pass


# ───────────────────────── config / transport ─────────────────────────
def config(overrides=None):
    cfg = {
        "api_key": os.environ.get("LLM_API_KEY", "").strip(),
        "base_url": os.environ.get("LLM_BASE_URL", "https://api.openai.com/v1").strip().rstrip("/"),
        "model": os.environ.get("LLM_MODEL", "gpt-4o-mini").strip(),
    }
    cfg.update({k: v for k, v in (overrides or {}).items() if v})
    return cfg


def _safe_base(url):
    try:
        p = urlparse(url)
    except Exception:
        return False
    if p.scheme not in ("https", "http"):
        return False
    if p.scheme == "http":
        if p.hostname not in ("localhost", "127.0.0.1", "::1"):
            return False
        if os.environ.get("LLM_ALLOW_LOCAL") != "1":
            return False
    if not p.hostname:
        return False
    if p.hostname in ("localhost", "127.0.0.1", "::1"):
        return True
    try:
        ip = ipaddress.ip_address(socket.gethostbyname(p.hostname))
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
            return False
    except (socket.gaierror, ValueError):
        return False
    return True


def enabled(overrides=None):
    cfg = config(overrides)
    return bool(cfg["api_key"])


def chat(messages, temperature=0.2, timeout=20, overrides=None):
    """Return assistant text or None when no key / any failure."""
    cfg = config(overrides)
    if not cfg["api_key"]:
        return None
    if not _safe_base(cfg["base_url"]):
        return None
    url = cfg["base_url"] + "/chat/completions"
    body = json.dumps({
        "model": cfg["model"],
        "messages": messages,
        "temperature": temperature,
    }).encode()
    req = urllib.request.Request(url, data=body, method="POST", headers={
        "Content-Type": "application/json",
        "Authorization": "Bearer " + cfg["api_key"],
    })
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8", "replace"))
        return data["choices"][0]["message"]["content"]
    except Exception:
        return None


def _json_object(text):
    if not text:
        return None
    text = text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```[a-zA-Z]*\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        return json.loads(text)
    except Exception:
        pass
    m = re.search(r"\{.*\}", text, re.S)
    if m:
        try:
            return json.loads(m.group(0))
        except Exception:
            return None
    return None


def _clamp(value, default=0.5):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return default
    return max(0.0, min(1.0, value))


# ───────────────────────── planning ─────────────────────────
PLAN_SYSTEM = (
    "You are an automation planner. Choose and order skills from the supplied catalog "
    "to handle an inbound lead. Reply with JSON only: "
    '{"steps":[{"skill":"name","payload":{}}]}. '
    "Use only skill names from the catalog. Keep it between 3 and 8 steps. "
    "Always include capture_lead first. Never invent skills."
)


def plan(goal, skill_catalog):
    catalog_text = json.dumps(skill_catalog, indent=2)
    text = chat([
        {"role": "system", "content": PLAN_SYSTEM},
        {"role": "user", "content": f"Catalog:\n{catalog_text}\n\nRequest:\n{goal}"},
    ], temperature=0.1)
    data = _json_object(text)
    if isinstance(data, dict) and isinstance(data.get("steps"), list):
        return data["steps"]
    if isinstance(data, list):
        return data
    return fallback_plan(goal)


def fallback_plan(goal):
    g = (goal or "").lower()
    steps = [{"skill": "capture_lead", "payload": {}}]
    if any(k in g for k in ("document", "invoice", "contract", "extract")):
        steps += [{"skill": "enrich_lead", "payload": {}}]
    steps += [{"skill": "qualify_lead", "payload": {}},
              {"skill": "draft_reply", "payload": {}},
              {"skill": "send_ack_email", "payload": {}},
              {"skill": "send_webhook", "payload": {}},
              {"skill": "send_ai_email", "payload": {}}]
    return steps


# ───────────────────────── lead qualification ─────────────────────────
QUALIFY_SYSTEM = (
    "You qualify inbound B2B leads for an AI automation agency. "
    "Reply with JSON only: {\"score\": 0-100, \"band\": \"hot|warm|cold\", "
    "\"reason\": \"one sentence\", \"confidence\": 0-1}. "
    "Confidence reflects how certain you are from the available data."
)


def _rule_score(lead):
    text = " ".join(str(lead.get(k) or "") for k in ("bottleneck", "company", "team", "source")).lower()
    score = 45
    hot_terms = ("whatsapp", "chatbot", "automate", "automation", "workflow", "lead",
                 "invoice", "document", "support", "agent", "ai")
    for term in hot_terms:
        if term in text:
            score += 5
    if any(k in text for k in ("enterprise", "1000+", "201-1000", "51-200")):
        score += 8
    if any(k in text for k in ("urgent", "asap", "this month", "budget")):
        score += 6
    score = max(10, min(95, score))
    band = "hot" if score >= 75 else ("warm" if score >= 50 else "cold")
    return {
        "score": score,
        "band": band,
        "reason": ("Rule-based scoring (no LLM key configured): matched automation "
                   "intent keywords in the inbound request."),
        "confidence": 0.5,
        "engine": "rules",
    }


def qualify_lead(lead, overrides=None):
    if enabled(overrides):
        text = chat([
            {"role": "system", "content": QUALIFY_SYSTEM},
            {"role": "user", "content": json.dumps(lead, default=str)},
        ], overrides=overrides)
        data = _json_object(text)
        if isinstance(data, dict):
            return {
                "score": int(max(0, min(100, float(data.get("score", 50))))),
                "band": str(data.get("band", "warm"))[:12],
                "reason": str(data.get("reason", ""))[:400],
                "confidence": _clamp(data.get("confidence"), 0.5),
                "engine": "llm",
            }
    return _rule_score(lead)


# ───────────────────────── reply drafting ─────────────────────────
DRAFT_SYSTEM = (
    "You write short, specific B2B follow-up emails for an AI automation agency. "
    "Reply with JSON only: {\"subject\": \"...\", \"body\": \"...\", \"confidence\": 0-1}. "
    "Keep the body under 130 words, reference the prospect's bottleneck, and propose "
    "a 20-minute audit. Confidence reflects how well the inbound data supports the draft."
)


def _rule_draft(lead):
    name = str(lead.get("name") or "there").split()[0]
    company = lead.get("company") or "your team"
    bottleneck = (lead.get("bottleneck") or "repetitive manual work").strip().rstrip(".")
    return {
        "subject": f"Quick idea for {company}",
        "body": (f"Hi {name},\n\nThanks for reaching out. You mentioned that "
                 f"“{bottleneck}” is eating time at {company}.\n\n"
                 "That is usually a good fit for a small, monitored automation: one intake "
                 "flow that captures the request, enriches it, and routes it to the right "
                 "person — with a human check before anything is sent.\n\n"
                 "We could map it in a 20-minute audit and show you the hours saved. "
                 "Would a short call this week work?\n\n— AI Automation Services"),
        "confidence": 0.5,
        "engine": "rules",
        "channel": "email",
    }


def draft_reply(lead, qualification=None, overrides=None):
    if enabled(overrides):
        prompt = {"lead": lead, "qualification": qualification or {}}
        text = chat([
            {"role": "system", "content": DRAFT_SYSTEM},
            {"role": "user", "content": json.dumps(prompt, default=str)},
        ], temperature=0.4, overrides=overrides)
        data = _json_object(text)
        if isinstance(data, dict) and data.get("body"):
            return {
                "subject": str(data.get("subject") or "Quick idea")[:200],
                "body": str(data.get("body"))[:6000],
                "confidence": _clamp(data.get("confidence"), 0.5),
                "engine": "llm",
                "channel": "email",
            }
    return _rule_draft(lead)


# ───────────────────────── demo chat ─────────────────────────
DEMO_SYSTEM = (
    "You are the AI demo assistant for AI Automation Services, an agency that builds "
    "WhatsApp AI agents and program-controlled workflow automation. Answer in 1-3 short "
    "sentences, be concrete about pricing (Starter $4,500 one-time, Growth $9,500 + "
    "$1,500/mo, Enterprise custom), and invite the visitor to book a free audit. "
    "Reply with JSON only: {\"reply\": \"...\", \"confidence\": 0-1}."
)


def demo_reply(message, history=None, overrides=None):
    if enabled(overrides):
        messages = [{"role": "system", "content": DEMO_SYSTEM}]
        for item in (history or [])[-6:]:
            role = "assistant" if item.get("role") == "assistant" else "user"
            messages.append({"role": role, "content": str(item.get("content", ""))[:1000]})
        messages.append({"role": "user", "content": message})
        text = chat(messages, temperature=0.5, overrides=overrides)
        data = _json_object(text)
        if isinstance(data, dict) and data.get("reply"):
            return {"reply": str(data["reply"])[:1200],
                    "confidence": _clamp(data.get("confidence"), 0.6),
                    "engine": "llm"}
    return {
        "reply": ("I can help with that. We build WhatsApp AI agents, lead enrichment and "
                  "monitored workflow automation. Most projects start with a free 45-minute "
                  "audit, then a 14-day pilot. Want me to book that for you? Just say "
                  "“book a demo”."),
        "confidence": 0.5,
        "engine": "rules",
    }
