"""
Skill registry — atomic, program-controlled capabilities.

Each skill is a plain dict:
  name, description, requires_ai, payload_schema,
  validate(payload), execute(store, ctx, payload)

`store` is the adapter defined in app.py (DB + email + WhatsApp + HTTP + reviews).
`ctx` is the mutable run context shared between steps (lead, confidence, draft...).
The engine — not the AI — decides what is legal and executes every step.
"""
import json


# ───────────────────────── helpers ─────────────────────────
def _lead(store, ctx):
    lead = ctx.get("lead") or store.get_lead(ctx["lead_id"])
    if not lead:
        raise ValueError(f"lead #{ctx.get('lead_id')} not found")
    ctx["lead"] = lead
    return lead


def _str(value, limit=4000):
    return ("" if value is None else str(value))[:limit]


# ───────────────────────── skills ─────────────────────────
def capture_lead(store, ctx, payload):
    lead = _lead(store, ctx)
    ctx["source"] = lead.get("source") or "website"
    return {"lead_id": lead["id"], "email": lead["email"], "company": lead["company"]}


def enrich_lead(store, ctx, payload):
    lead = _lead(store, ctx)
    domain = (lead["email"].split("@")[-1] if "@" in lead["email"] else "").lower()
    # Deterministic, network-free enrichment. Swap for a real provider if you add one.
    ctx["enrichment"] = {
        "domain": domain,
        "company": lead.get("company"),
        "team": lead.get("team"),
        "source": lead.get("source"),
    }
    return ctx["enrichment"]


def qualify_lead(store, ctx, payload):
    lead = _lead(store, ctx)
    result = store.llm_qualify(lead)
    ctx["qualification"] = result
    ctx["confidence"] = float(result.get("confidence", 0.5))
    return result


def draft_reply(store, ctx, payload):
    lead = _lead(store, ctx)
    draft = store.llm_draft(lead, ctx.get("qualification") or {})
    ctx["draft"] = draft
    ctx["confidence"] = float(draft.get("confidence", 0.5))
    return {"channel": draft.get("channel", "email"),
            "subject": draft.get("subject", "")[:200],
            "confidence": ctx["confidence"]}


def send_ack_email(store, ctx, payload):
    lead = _lead(store, ctx)
    if store.setting("auto_ack", "1") != "1":
        store.log("email", "Auto-acknowledgement disabled — skipped", "skipped")
        return {"status": "skipped"}
    subject, body = store.ack_body(lead)
    status = store.queue_email(lead["email"], subject, body, lead["id"])
    return {"status": status, "to": lead["email"]}


def send_webhook(store, ctx, payload):
    lead = _lead(store, ctx)
    url = (store.setting("automation_webhook") or "").strip()
    event = {
        "event": "lead.created",
        "lead": {
            "id": lead["id"], "name": lead["name"], "email": lead["email"],
            "company": lead["company"], "team_size": lead.get("team"),
            "bottleneck": lead.get("bottleneck"), "source": lead.get("source"),
            "created_at": lead.get("created_at"),
        },
        "qualification": ctx.get("qualification"),
    }
    if not url:
        store.log("webhook", "No webhook configured — skipped", "skipped")
        return {"status": "skipped"}
    result = store.http_post(url, event, {"X-Source": "ai-automation-service.io"})
    return result


def send_ai_email(store, ctx, payload):
    lead = _lead(store, ctx)
    draft = ctx.get("draft") or store.llm_draft(lead, ctx.get("qualification") or {})
    confidence = float(ctx.get("confidence", draft.get("confidence", 0.5)))
    subject = draft.get("subject") or "A quicker way to handle your intake"
    body = draft.get("body") or draft.get("text") or ""
    if confidence < store.threshold:
        review_id = store.create_review(
            "ai_email", lead["id"], confidence,
            {"to": lead["email"], "subject": subject, "body": body, "lead_id": lead["id"],
             "reason": "AI confidence below threshold"})
        store.log("review", f"AI email to {lead['email']} held for review "
                            f"(confidence {confidence:.2f} < {store.threshold:.2f})", "review")
        return {"status": "review", "review_id": review_id, "confidence": confidence}
    status = store.queue_email(lead["email"], subject, body, lead["id"])
    return {"status": status, "confidence": confidence}


def send_whatsapp(store, ctx, payload):
    lead = _lead(store, ctx)
    phone = payload.get("phone") or lead.get("phone") or ""
    if not phone:
        return {"status": "skipped", "reason": "no phone on lead"}
    draft = ctx.get("draft") or {}
    body = payload.get("body") or draft.get("body") or ""
    workspace_id = int(payload.get("workspace_id") or ctx.get("workspace_id") or store.default_workspace())
    confidence = float(ctx.get("confidence", 0.5))
    if confidence < store.threshold and not payload.get("bypass_gate"):
        review_id = store.create_review(
            "whatsapp", lead["id"], confidence,
            {"workspace_id": workspace_id, "phone": phone, "body": body,
             "lead_id": lead["id"], "reason": "AI confidence below threshold"})
        store.log("review", f"WhatsApp reply to {phone} held for review "
                            f"(confidence {confidence:.2f})", "review")
        return {"status": "review", "review_id": review_id}
    status = store.wa_send(workspace_id, phone, body, confidence=confidence,
                           ai_generated=True, bypass_gate=True)
    return {"status": status}


def create_review_task(store, ctx, payload):
    lead = _lead(store, ctx)
    draft = ctx.get("draft") or {}
    confidence = float(ctx.get("confidence", 0.5))
    review_id = store.create_review(
        payload.get("kind", "manual_review"), lead["id"], confidence,
        {"lead": lead, "draft": draft, "note": payload.get("note", "")})
    return {"review_id": review_id}


def tag_contact(store, ctx, payload):
    lead = _lead(store, ctx)
    tags = payload.get("tags") or ["inbound"]
    store.log("tag", f"Lead #{lead['id']} tagged: {', '.join(map(str, tags))}", "ok")
    return {"tags": tags}


def update_lead_status(store, ctx, payload):
    lead = _lead(store, ctx)
    status = payload.get("status", "contacted")
    if status not in ("new", "contacted", "qualified", "won", "lost"):
        raise ValueError("invalid lead status")
    store.set_lead_status(lead["id"], status)
    return {"status": status}


# ───────────────────────── registry ─────────────────────────
def _schema(properties=None, required=None):
    return {"type": "object", "properties": properties or {}, "required": required or []}


SKILLS = {
    "capture_lead": {
        "name": "capture_lead",
        "description": "Load and verify the inbound lead record.",
        "requires_ai": 0,
        "payload_schema": _schema({"lead_id": {"type": "integer"}}, ["lead_id"]),
        "validate": lambda p: None,
        "execute": capture_lead,
    },
    "enrich_lead": {
        "name": "enrich_lead",
        "description": "Derive company / domain / source context from the lead.",
        "requires_ai": 0,
        "payload_schema": _schema(),
        "validate": lambda p: None,
        "execute": enrich_lead,
    },
    "qualify_lead": {
        "name": "qualify_lead",
        "description": "Score the lead and return a calibrated confidence.",
        "requires_ai": 1,
        "payload_schema": _schema(),
        "validate": lambda p: None,
        "execute": qualify_lead,
    },
    "draft_reply": {
        "name": "draft_reply",
        "description": "Draft a personalised reply and attach a confidence score.",
        "requires_ai": 1,
        "payload_schema": _schema(),
        "validate": lambda p: None,
        "execute": draft_reply,
    },
    "send_ack_email": {
        "name": "send_ack_email",
        "description": "Send (or queue) the transactional acknowledgement email.",
        "requires_ai": 0,
        "payload_schema": _schema(),
        "validate": lambda p: None,
        "execute": send_ack_email,
    },
    "send_webhook": {
        "name": "send_webhook",
        "description": "POST the lead event to the configured automation webhook.",
        "requires_ai": 0,
        "payload_schema": _schema(),
        "validate": lambda p: None,
        "execute": send_webhook,
    },
    "send_ai_email": {
        "name": "send_ai_email",
        "description": "Send the AI-drafted email — blocked below the confidence threshold.",
        "requires_ai": 1,
        "payload_schema": _schema(),
        "validate": lambda p: None,
        "execute": send_ai_email,
    },
    "send_whatsapp": {
        "name": "send_whatsapp",
        "description": "Send an AI-drafted WhatsApp reply — gated by confidence.",
        "requires_ai": 1,
        "payload_schema": _schema({"phone": {"type": "string"}, "workspace_id": {"type": "integer"}}),
        "validate": lambda p: None,
        "execute": send_whatsapp,
    },
    "create_review_task": {
        "name": "create_review_task",
        "description": "Create a human-review task from the current draft.",
        "requires_ai": 0,
        "payload_schema": _schema(),
        "validate": lambda p: None,
        "execute": create_review_task,
    },
    "tag_contact": {
        "name": "tag_contact",
        "description": "Tag the lead/contact with one or more labels.",
        "requires_ai": 0,
        "payload_schema": _schema({"tags": {"type": "array", "items": {"type": "string"}}}),
        "validate": lambda p: None,
        "execute": tag_contact,
    },
    "update_lead_status": {
        "name": "update_lead_status",
        "description": "Move the lead to a new pipeline status.",
        "requires_ai": 0,
        "payload_schema": _schema({"status": {"type": "string"}}),
        "validate": lambda p: None,
        "execute": update_lead_status,
    },
}


def catalog():
    """Metadata only — safe to show to an LLM or the admin UI."""
    return [{"name": s["name"], "description": s["description"],
             "requires_ai": bool(s["requires_ai"]),
             "payload_schema": s["payload_schema"]}
            for s in SKILLS.values()]


def get(name):
    return SKILLS.get(name)


def validate_plan(plan):
    """Validate an AI-generated plan in code. Returns a normalized list."""
    if not isinstance(plan, list) or not plan:
        raise ValueError("plan must be a non-empty list")
    if len(plan) > 15:
        raise ValueError("plan too long")
    normalized = []
    for item in plan:
        if isinstance(item, str):
            item = {"skill": item, "payload": {}}
        if not isinstance(item, dict):
            raise ValueError("each plan step must be an object")
        name = item.get("skill") or item.get("name")
        if name not in SKILLS:
            raise ValueError(f"unknown skill: {name}")
        payload = item.get("payload") or {}
        if not isinstance(payload, dict):
            raise ValueError(f"payload for {name} must be an object")
        check = SKILLS[name].get("validate")
        if check:
            check(payload)
        normalized.append({"skill": name, "payload": payload})
    return normalized


DEFAULT_PLAN = [
    {"skill": "capture_lead", "payload": {}},
    {"skill": "enrich_lead", "payload": {}},
    {"skill": "qualify_lead", "payload": {}},
    {"skill": "draft_reply", "payload": {}},
    {"skill": "send_ack_email", "payload": {}},
    {"skill": "send_webhook", "payload": {}},
    {"skill": "send_ai_email", "payload": {}},
]
