"""
Program-controlled workflow engine.

AI plans → code validates → code executes. Workflow templates are cached by a
normalized request key so a repeated request never needs another planning call.
Confidence-gated sends are diverted to the human review queue, never auto-sent.

The engine is storage-agnostic: app.py passes a `store` adapter that supplies
DB, email, WhatsApp, HTTP and review primitives.
"""
import hashlib
import json
import re

import llm
import skills


# ───────────────────────── request normalization ─────────────────────────
EMAIL_RE = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")
URL_RE = re.compile(r"https?://\S+")
NUMBER_RE = re.compile(r"\b\d[\d,.\-]*\b")
QUOTED_RE = re.compile(r"[\"“”']([^\"“”']{0,120})[\"“”']")


def normalize_request(text):
    """Replace volatile tokens with stable placeholders so the template key
    matches similar inbound requests (email addresses, URLs, numbers, quotes)."""
    value = (text or "").strip().lower()
    value = EMAIL_RE.sub("<email>", value)
    value = URL_RE.sub("<url>", value)
    value = QUOTED_RE.sub("<quoted>", value)
    value = NUMBER_RE.sub("<num>", value)
    value = re.sub(r"\s+", " ", value)
    return value[:600]


def template_key_for(goal):
    return hashlib.sha1(normalize_request(goal).encode("utf-8")).hexdigest()


def goal_for_lead(lead):
    return (f"Automate inbound lead from {lead.get('company') or 'unknown company'} "
            f"(team {lead.get('team') or 'unknown'}). Bottleneck: "
            f"{lead.get('bottleneck') or 'general repetitive work'}. "
            f"Source: {lead.get('source') or 'website'}.")


# ───────────────────────── plan acquisition ─────────────────────────
def acquire_plan(store, lead):
    goal = goal_for_lead(lead)
    key = template_key_for(goal)

    template = store.get_template(key)
    if template and template["status"] == "active":
        try:
            steps = json.loads(template["steps"])
            steps = skills.validate_plan(steps)
            store.log("workflow", f"Template reused for lead #{lead['id']} "
                                  f"(“{template['name']}”) — no planning call", "template_reused")
            return steps, key, template["name"], "reused"
        except Exception as exc:  # corrupted template: re-plan
            store.log("workflow", f"Template #{template['id']} invalid ({exc}); re-planning", "error")

    plan = llm.plan(goal, skills.catalog())
    try:
        steps = skills.validate_plan(plan)
    except Exception as exc:
        store.log("workflow", f"AI plan rejected: {exc}", "error")
        raise

    name = f"Inbound lead · {(lead.get('company') or 'Unknown')[:40]}"
    store.save_template(key, name, steps, "inactive")
    store.log("workflow", f"AI plan created for lead #{lead['id']} ({len(steps)} steps) — "
                          "awaiting admin approval", "pending_approval")
    return steps, key, name, "planned"


# ───────────────────────── execution ─────────────────────────
def run_lead(store, lead_id):
    lead = store.get_lead(lead_id)
    if not lead:
        raise ValueError(f"lead #{lead_id} not found")

    steps, key, name, mode = acquire_plan(store, lead)
    ctx = {
        "lead_id": lead_id,
        "lead": lead,
        "confidence": 1.0,
        "results": {},
        "template_key": key,
        "template_name": name,
        "template_mode": mode,
    }

    for index, step in enumerate(steps, start=1):
        skill_name = step["skill"]
        entry = skills.get(skill_name)
        if not entry:
            raise ValueError(f"skill became unavailable: {skill_name}")
        payload = step.get("payload") or {}

        # Human-review steps are cheap; everything else executes in code.
        try:
            result = entry["execute"](store, ctx, payload)
        except Exception as exc:
            store.log("step", f"Step {index}/{len(steps)} {skill_name} failed: {exc}", "error")
            raise

        if not isinstance(result, dict):
            result = {"result": result}
        result["step"] = index
        ctx["results"][skill_name] = result
        store.log("step", f"{index}/{len(steps)} {skill_name} → "
                          f"{json.dumps(result, default=str)[:220]}", "ok")

    store.log("workflow", f"Pipeline finished for lead #{lead_id} "
                          f"({mode} template, {len(steps)} steps)", "ok")
    return ctx


def execute_steps(store, steps, ctx):
    """Used by the WhatsApp/review paths to run an explicit step list."""
    for index, step in enumerate(steps, start=1):
        name = step["skill"] if isinstance(step, dict) else step
        payload = step.get("payload", {}) if isinstance(step, dict) else {}
        entry = skills.get(name)
        if not entry:
            raise ValueError(f"unknown skill: {name}")
        result = entry["execute"](store, ctx, payload)
        ctx.setdefault("results", {})[name] = result
    return ctx
