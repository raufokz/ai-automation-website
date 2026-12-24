"""AI Images — image generation through a ComfyUI server (or an OpenAI-compatible API).

ComfyUI flow: build an API-format node graph (the built-in txt2img graph or a
custom workflow with {{placeholders}}), POST /prompt, poll /history/<id>, then
download every output image through /view and store it privately.
"""
import json
import os
import random
import re
import time
import urllib.parse

from flask import Blueprint, abort, jsonify, request, send_file

from . import common as c

bp = Blueprint("suite_images", __name__)
bp.before_request(c.guard)

SCHEMA = """
CREATE TABLE IF NOT EXISTS img_generations (
    id INTEGER PRIMARY KEY, org_id INTEGER, user_id INTEGER, provider TEXT, prompt TEXT,
    negative TEXT DEFAULT '', params TEXT DEFAULT '{}', workflow_id INTEGER,
    status TEXT DEFAULT 'queued', error TEXT DEFAULT '', remote_id TEXT DEFAULT '',
    images TEXT DEFAULT '[]', favorite INTEGER DEFAULT 0, created_at TEXT, finished_at TEXT);
CREATE TABLE IF NOT EXISTS img_workflows (
    id INTEGER PRIMARY KEY, org_id INTEGER, name TEXT, description TEXT DEFAULT '',
    graph TEXT, created_by INTEGER, created_at TEXT);
CREATE INDEX IF NOT EXISTS idx_img_gen_org ON img_generations(org_id, id);
"""

CREDITS_PER_IMAGE = {"comfyui": 1, "openai": 8}
SIZES = {"512x512", "768x768", "1024x1024", "832x1216", "1216x832", "1024x1536", "1536x1024",
         "1024x1792", "1792x1024", "640x960", "960x640"}
PLACEHOLDERS = ("prompt", "negative", "seed", "width", "height", "steps", "cfg", "checkpoint",
                "sampler", "scheduler", "batch")


def summary(org_id, user_id):
    row = c.one("SELECT COUNT(*) AS n, SUM(status IN ('queued','running')) AS active FROM "
                "img_generations WHERE org_id=?", (org_id,))
    return {"images": {"generations": row["n"] or 0, "active": row["active"] or 0}}


def on_boot():
    c.x("UPDATE img_generations SET status='failed', error='Interrupted by a server restart.' "
        "WHERE status IN ('queued','running')")


# ── ComfyUI client ──────────────────────────────────────────────────────────
def _comfy_headers():
    cfg = c.comfy_cfg()
    headers = {"Content-Type": "application/json"}
    if cfg["api_key"]:
        headers["Authorization"] = "Bearer " + cfg["api_key"]
    return headers


def comfy_get(path, timeout=15):
    cfg = c.comfy_cfg()
    if not cfg["url"]:
        return None, "ComfyUI is not configured."
    return c.http_json(cfg["url"] + path, headers=_comfy_headers(), timeout=timeout)


def comfy_options():
    """Checkpoints, samplers and schedulers advertised by the ComfyUI server."""
    out = {"checkpoints": [], "samplers": [], "schedulers": []}
    data, error = comfy_get("/object_info/CheckpointLoaderSimple")
    if error:
        return out, error
    try:
        out["checkpoints"] = data["CheckpointLoaderSimple"]["input"]["required"]["ckpt_name"][0]
    except Exception:
        pass
    data, error2 = comfy_get("/object_info/KSampler")
    try:
        req = data["KSampler"]["input"]["required"]
        out["samplers"] = req["sampler_name"][0]
        out["schedulers"] = req["scheduler"][0]
    except Exception:
        pass
    return out, ""


def default_graph(p):
    return {
        "3": {"class_type": "KSampler", "_meta": {"title": "KSampler"},
              "inputs": {"seed": p["seed"], "steps": p["steps"], "cfg": p["cfg"],
                         "sampler_name": p["sampler"], "scheduler": p["scheduler"],
                         "denoise": 1, "model": ["4", 0], "positive": ["6", 0],
                         "negative": ["7", 0], "latent_image": ["5", 0]}},
        "4": {"class_type": "CheckpointLoaderSimple", "_meta": {"title": "Load Checkpoint"},
              "inputs": {"ckpt_name": p["checkpoint"]}},
        "5": {"class_type": "EmptyLatentImage", "_meta": {"title": "Empty Latent Image"},
              "inputs": {"width": p["width"], "height": p["height"], "batch_size": p["batch"]}},
        "6": {"class_type": "CLIPTextEncode", "_meta": {"title": "Positive prompt"},
              "inputs": {"text": p["prompt"], "clip": ["4", 1]}},
        "7": {"class_type": "CLIPTextEncode", "_meta": {"title": "Negative prompt"},
              "inputs": {"text": p["negative"], "clip": ["4", 1]}},
        "8": {"class_type": "VAEDecode", "_meta": {"title": "VAE Decode"},
              "inputs": {"samples": ["3", 0], "vae": ["4", 2]}},
        "9": {"class_type": "SaveImage", "_meta": {"title": "Save Image"},
              "inputs": {"filename_prefix": "suite", "images": ["8", 0]}},
    }


def fill_placeholders(node, p):
    """Replace {{name}} placeholders; an exact match keeps the value's type."""
    if isinstance(node, dict):
        return {k: fill_placeholders(v, p) for k, v in node.items()}
    if isinstance(node, list):
        return [fill_placeholders(v, p) for v in node]
    if isinstance(node, str):
        m = re.fullmatch(r"\{\{\s*(\w+)\s*\}\}", node)
        if m and m.group(1) in p:
            return p[m.group(1)]
        return re.sub(r"\{\{\s*(\w+)\s*\}\}",
                      lambda mm: str(p.get(mm.group(1), mm.group(0))), node)
    return node


def validate_graph(graph):
    if not isinstance(graph, dict) or not graph:
        return "Workflow must be a JSON object in ComfyUI API format (use 'Save (API Format)')."
    if "nodes" in graph and "links" in graph:
        return ("This looks like a UI workflow. In ComfyUI enable dev mode and use "
                "'Save (API Format)', then upload that file.")
    if len(graph) > 400:
        return "Workflow has too many nodes."
    for nid, node in graph.items():
        if not isinstance(node, dict) or "class_type" not in node or not isinstance(
                node.get("inputs", {}), dict):
            return f"Node {nid} is missing class_type/inputs."
    if not any(n.get("class_type") in ("SaveImage", "PreviewImage") or "Save" in
               str(n.get("class_type")) for n in graph.values()):
        return "Workflow needs an output node such as SaveImage."
    return ""


def _run_comfy(gen_id):
    gen = c.one("SELECT * FROM img_generations WHERE id=?", (gen_id,))
    p = c.jload(gen["params"], {})
    p["prompt"], p["negative"] = gen["prompt"], gen["negative"]
    if gen["workflow_id"]:
        wf = c.one("SELECT graph FROM img_workflows WHERE id=? AND org_id=?",
                   (gen["workflow_id"], gen["org_id"]))
        if not wf:
            raise RuntimeError("Custom workflow no longer exists.")
        graph = fill_placeholders(c.jload(wf["graph"], {}), p)
    else:
        graph = default_graph(p)
    cfg = c.comfy_cfg()
    data, error = c.http_json(cfg["url"] + "/prompt", "POST", _comfy_headers(),
                              {"prompt": graph, "client_id": f"suite-{gen_id}"}, timeout=30)
    if error:
        raise RuntimeError(error)
    if data.get("node_errors"):
        raise RuntimeError("ComfyUI rejected the workflow: " +
                           json.dumps(data["node_errors"])[:500])
    prompt_id = data.get("prompt_id")
    if not prompt_id:
        raise RuntimeError("ComfyUI did not return a prompt_id: " + json.dumps(data)[:300])
    c.x("UPDATE img_generations SET status='running', remote_id=? WHERE id=?",
        (prompt_id, gen_id))
    deadline = time.time() + 15 * 60
    outputs = None
    while time.time() < deadline:
        hist, error = c.http_json(cfg["url"] + f"/history/{prompt_id}", headers=_comfy_headers(),
                                  timeout=15)
        if hist and prompt_id in hist:
            entry = hist[prompt_id]
            status = entry.get("status", {})
            if status.get("status_str") == "error":
                msgs = [m for m in status.get("messages", []) if m and m[0] == "execution_error"]
                detail = msgs[0][1].get("exception_message", "") if msgs else "execution error"
                raise RuntimeError("ComfyUI execution failed: " + str(detail)[:400])
            if entry.get("outputs") and status.get("completed", True):
                outputs = entry["outputs"]
                break
        time.sleep(1.5)
    if outputs is None:
        raise RuntimeError("Timed out waiting for ComfyUI (15 minutes).")
    stored = []
    for node_out in outputs.values():
        for img in node_out.get("images", []) or []:
            if img.get("type") not in ("output", "temp"):
                continue
            query = urllib.parse.urlencode({"filename": img.get("filename", ""),
                                            "subfolder": img.get("subfolder", ""),
                                            "type": img.get("type", "output")})
            status, headers, raw, error = c.http_call(cfg["url"] + "/view?" + query,
                                                      headers=_comfy_headers(), timeout=60)
            if error or not raw:
                continue
            ext = os.path.splitext(img.get("filename", ""))[1].lower()
            ext = ext if ext in (".png", ".jpg", ".jpeg", ".webp", ".gif") else ".png"
            stored.append(c.store_bytes(raw, "images", gen["org_id"], ext))
    if not stored:
        raise RuntimeError("Workflow finished but produced no images.")
    return stored


def _run_openai(gen_id):
    gen = c.one("SELECT * FROM img_generations WHERE id=?", (gen_id,))
    p = c.jload(gen["params"], {})
    cfg = c.ai_config(gen["org_id"])
    payload = {"model": p.get("model") or "gpt-image-1", "prompt": gen["prompt"],
               "n": p.get("batch", 1), "size": f"{p['width']}x{p['height']}"}
    if payload["model"].startswith("dall-e"):
        payload["response_format"] = "b64_json"
    if payload["model"] == "dall-e-3":
        payload["n"] = 1
    data, error = c.http_json(cfg["base_url"] + "/images/generations", "POST",
                              {"Authorization": "Bearer " + cfg["api_key"]}, payload, timeout=180)
    if error:
        raise RuntimeError(error)
    stored = []
    import base64
    for item in (data or {}).get("data", []):
        if item.get("b64_json"):
            stored.append(c.store_bytes(base64.b64decode(item["b64_json"]), "images",
                                        gen["org_id"], ".png"))
        elif item.get("url"):
            fetched = c.safe_fetch(item["url"], timeout=60, max_bytes=30_000_000)
            if fetched["body"]:
                stored.append(c.store_bytes(fetched["body"], "images", gen["org_id"], ".png"))
    if not stored:
        raise RuntimeError("The image API returned no images.")
    return stored


def process(gen_id):
    gen = c.one("SELECT * FROM img_generations WHERE id=?", (gen_id,))
    if not gen:
        return
    c.x("UPDATE img_generations SET status='running' WHERE id=?", (gen_id,))
    try:
        stored = _run_comfy(gen_id) if gen["provider"] == "comfyui" else _run_openai(gen_id)
        cost = CREDITS_PER_IMAGE.get(gen["provider"], 1) * len(stored)
        c.charge(gen["org_id"], cost, f"images.{gen['provider']}",
                 f"generation:{gen_id} images:{len(stored)}")
        c.x("UPDATE img_generations SET status='succeeded', images=?, finished_at=?, error='' "
            "WHERE id=?", (json.dumps(stored), c.now_iso(), gen_id))
    except Exception as exc:
        c.x("UPDATE img_generations SET status='failed', error=?, finished_at=? WHERE id=?",
            (str(exc)[:1000], c.now_iso(), gen_id))


# ═══════════════════════════ API ═══════════════════════════
@bp.get("/api/apps/images/state")
@c.member_required()
def state():
    _, org, _ = c.ctx()
    comfy = bool(c.comfy_cfg()["url"])
    options, comfy_error = (comfy_options() if comfy else ({"checkpoints": [], "samplers": [],
                                                           "schedulers": []}, ""))
    workflows = c.q("SELECT id,name,description,created_at FROM img_workflows WHERE org_id=? "
                    "ORDER BY name", (org["id"],))
    return jsonify({"providers": {"comfyui": comfy, "openai": bool(c.ai_config()["api_key"])},
                    "comfy_error": comfy_error, "options": options, "workflows": workflows,
                    "credits": c.credits_available(org["id"]), "cost": CREDITS_PER_IMAGE,
                    "placeholders": PLACEHOLDERS})


@bp.get("/api/apps/images/generations")
@c.member_required()
def generations():
    _, org, _ = c.ctx()
    sql = ("SELECT g.*, u.name AS user_name FROM img_generations g LEFT JOIN users u ON "
           "u.id=g.user_id WHERE g.org_id=?")
    args = [org["id"]]
    if request.args.get("favorites") == "1":
        sql += " AND g.favorite=1"
    term = c.s(request.args.get("q"), 100)
    if term:
        sql += " AND g.prompt LIKE ?"
        args.append(f"%{term}%")
    sql += " ORDER BY g.id DESC LIMIT 120"
    rows = c.q(sql, args)
    for r in rows:
        r["params"] = c.jload(r["params"], {})
        r["count"] = len(c.jload(r["images"], []))
        r.pop("images", None)
    return jsonify({"generations": rows})


@bp.post("/api/apps/images/generate")
@c.member_required(write=True)
def generate():
    user, org, _ = c.ctx()
    data = c.body()
    provider = data.get("provider") if data.get("provider") in ("comfyui", "openai") else "comfyui"
    prompt = c.s(data.get("prompt"), 4000)
    if not prompt:
        return c.err("Write a prompt first.")
    if provider == "comfyui" and not c.comfy_cfg()["url"]:
        return c.setup_required(["ComfyUI URL (Admin → Integrations → ComfyUI)"],
                                "ComfyUI is not connected. Start ComfyUI and add its URL.")
    if provider == "openai" and not c.ai_config()["api_key"]:
        return c.setup_required(["LLM_API_KEY (Admin → Integrations → OpenAI)"],
                                "No OpenAI-compatible image API is configured.")
    size = c.s(data.get("size"), 12) or "1024x1024"
    if size not in SIZES:
        return c.err("Unsupported size.")
    width, height = (int(v) for v in size.split("x"))
    batch = c.as_int(data.get("batch"), 1, 1, 4)
    blocked = c.ensure_credits(org["id"], CREDITS_PER_IMAGE[provider] * batch)
    if blocked:
        return blocked
    if c.one("SELECT COUNT(*) AS n FROM img_generations WHERE org_id=? AND status IN "
             "('queued','running')", (org["id"],))["n"] >= 4:
        return c.err("Four generations are already running. Wait for one to finish.", 429)
    seed = c.as_int(data.get("seed"), -1)
    if seed < 0:
        seed = random.randint(1, 2 ** 48)
    params = {"width": width, "height": height, "batch": batch, "seed": seed,
              "steps": c.as_int(data.get("steps"), 20, 1, 150),
              "cfg": round(c.as_float(data.get("cfg"), 7.0, 1, 30), 2),
              "sampler": c.s(data.get("sampler"), 40) or "euler",
              "scheduler": c.s(data.get("scheduler"), 40) or "normal",
              "checkpoint": c.s(data.get("checkpoint"), 300),
              "model": c.s(data.get("model"), 60) or "gpt-image-1"}
    workflow_id = c.as_int(data.get("workflow_id"), 0) or None
    if provider == "comfyui":
        if workflow_id and not c.one("SELECT id FROM img_workflows WHERE id=? AND org_id=?",
                                     (workflow_id, org["id"])):
            return c.err("Workflow not found.")
        if not workflow_id and not params["checkpoint"]:
            return c.err("Choose a checkpoint (model) from your ComfyUI server.")
    gid = c.x("INSERT INTO img_generations (org_id,user_id,provider,prompt,negative,params,"
              "workflow_id,status,created_at) VALUES (?,?,?,?,?,?,?,'queued',?)",
              (org["id"], user["id"], provider, prompt, c.s(data.get("negative"), 4000),
               json.dumps(params), workflow_id if provider == "comfyui" else None, c.now_iso()))
    c.run_background(process, gid)
    return jsonify({"ok": True, "id": gid, "status": "queued", "seed": seed}), 202


@bp.get("/api/apps/images/generations/<int:gid>")
@c.member_required()
def get_generation(gid):
    _, org, _ = c.ctx()
    row = c.one("SELECT * FROM img_generations WHERE id=? AND org_id=?", (gid, org["id"]))
    if not row:
        abort(404)
    row["params"] = c.jload(row["params"], {})
    row["count"] = len(c.jload(row["images"], []))
    row.pop("images", None)
    if row["status"] == "running" and row["provider"] == "comfyui":
        queue, _ = comfy_get("/queue", timeout=5)
        if queue:
            row["queue_running"] = len(queue.get("queue_running", []))
            row["queue_pending"] = len(queue.get("queue_pending", []))
    return jsonify({"generation": row})


@bp.get("/api/apps/images/generations/<int:gid>/image/<int:index>")
@c.member_required()
def image_file(gid, index):
    _, org, _ = c.ctx()
    row = c.one("SELECT images, prompt FROM img_generations WHERE id=? AND org_id=?",
                (gid, org["id"]))
    if not row:
        abort(404)
    images = c.jload(row["images"], [])
    if index < 0 or index >= len(images):
        abort(404)
    path = c.upload_path(images[index])
    if not os.path.isfile(path):
        abort(404)
    ext = os.path.splitext(path)[1]
    name = re.sub(r"[^A-Za-z0-9]+", "-", row["prompt"][:40]).strip("-") or "image"
    return send_file(path, max_age=86400, as_attachment=request.args.get("download") == "1",
                     download_name=f"{name}-{gid}-{index + 1}{ext}")


@bp.post("/api/apps/images/generations/<int:gid>/favorite")
@c.member_required(write=True)
def favorite(gid):
    _, org, _ = c.ctx()
    row = c.one("SELECT favorite FROM img_generations WHERE id=? AND org_id=?", (gid, org["id"]))
    if not row:
        abort(404)
    c.x("UPDATE img_generations SET favorite=? WHERE id=?", (0 if row["favorite"] else 1, gid))
    return jsonify({"ok": True, "favorite": not row["favorite"]})


@bp.delete("/api/apps/images/generations/<int:gid>")
@c.member_required(write=True)
def delete_generation(gid):
    _, org, _ = c.ctx()
    row = c.one("SELECT * FROM img_generations WHERE id=? AND org_id=?", (gid, org["id"]))
    if not row:
        abort(404)
    if row["status"] in ("queued", "running"):
        return c.err("Wait for the generation to finish before deleting it.")
    for stored in c.jload(row["images"], []):
        c.remove_stored(stored)
    c.x("DELETE FROM img_generations WHERE id=?", (gid,))
    return jsonify({"ok": True})


# ── custom workflows ────────────────────────────────────────────────────────
@bp.post("/api/apps/images/workflows")
@c.member_required(write=True)
def create_workflow():
    c.allow_upload_size(4)
    user, org, _ = c.ctx()
    if request.files.get("file"):
        raw = request.files["file"].read(3_000_000)
        name = c.s(request.form.get("name"), 80) or os.path.splitext(
            request.files["file"].filename or "workflow")[0][:80]
        description = c.s(request.form.get("description"), 500)
        try:
            graph = json.loads(raw.decode("utf-8", "replace"))
        except Exception:
            return c.err("The file is not valid JSON.")
    else:
        data = c.body()
        name, description = c.s(data.get("name"), 80), c.s(data.get("description"), 500)
        graph = data.get("graph")
        if isinstance(graph, str):
            try:
                graph = json.loads(graph)
            except Exception:
                return c.err("Workflow JSON is invalid.")
    problem = validate_graph(graph)
    if problem:
        return c.err(problem)
    if not name:
        return c.err("Give the workflow a name.")
    wid = c.x("INSERT INTO img_workflows (org_id,name,description,graph,created_by,created_at) "
              "VALUES (?,?,?,?,?,?)", (org["id"], name, description, json.dumps(graph),
                                       user["id"], c.now_iso()))
    used = sorted({m for m in PLACEHOLDERS if "{{" + m + "}}" in json.dumps(graph).replace(" ", "")})
    return jsonify({"ok": True, "id": wid, "placeholders": used}), 201


@bp.get("/api/apps/images/workflows/<int:wid>")
@c.member_required()
def get_workflow(wid):
    _, org, _ = c.ctx()
    if wid == 0:
        sample = default_graph({"seed": "{{seed}}", "steps": "{{steps}}", "cfg": "{{cfg}}",
                                "sampler": "{{sampler}}", "scheduler": "{{scheduler}}",
                                "checkpoint": "{{checkpoint}}", "width": "{{width}}",
                                "height": "{{height}}", "batch": "{{batch}}",
                                "prompt": "{{prompt}}", "negative": "{{negative}}"})
        return jsonify({"workflow": {"id": 0, "name": "Default txt2img", "graph": sample,
                                     "description": "Built-in text-to-image graph."}})
    row = c.one("SELECT * FROM img_workflows WHERE id=? AND org_id=?", (wid, org["id"]))
    if not row:
        abort(404)
    row["graph"] = c.jload(row["graph"], {})
    return jsonify({"workflow": row})


@bp.delete("/api/apps/images/workflows/<int:wid>")
@c.member_required(write=True)
def delete_workflow(wid):
    _, org, _ = c.ctx()
    c.x("DELETE FROM img_workflows WHERE id=? AND org_id=?", (wid, org["id"]))
    return jsonify({"ok": True})
