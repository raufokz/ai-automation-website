# COMPLETE MASTER PROMPT — AI Automation Services (full-stack website + admin dashboard)

Copy everything inside the triple-quoted block below into any capable AI coding assistant (Cursor, Claude, ChatGPT, Windsurf…). It is fully self-contained: stack, schema, API contract, UI spec, automation behavior, design system, security and acceptance criteria.

---

"""You are a senior full-stack engineer. Build a complete, working, production-grade
marketing website + admin dashboard for "AI Automation Services" (domain ai-automation-services.io),
a done-for-you AI automation agency. The result must run with ONE command and have ZERO paid dependencies.

## 0. HARD CONSTRAINTS
- Stack: Python 3 + Flask (only dependency) + SQLite (stdlib). Frontend: vanilla HTML/CSS/JS — no frameworks, no build step, no npm.
- Runs with: `pip install flask && python3 backend/app.py`
- Serves BOTH the public site and /admin from one port (default 8000, env PORT override). Bind 0.0.0.0.
- No external network calls at runtime except: (a) the optional webhook POST on new leads, (b) optional SMTP send.
- No CDN, fonts or third-party assets on the public site — everything local/inline (works offline, iframe-embeddable).

## 1. PROJECT STRUCTURE (create exactly this)
```
ai-automation-services/
  index.html                ← public one-page site (rendered from API)
  css/style.css             ← site styles
  js/main.js                ← site JS (fetch content, render sections, form submit)
  images/                   ← hero.jpg, workflow.jpg, cta-bg.jpg, logo.png,
                              icon-{chatbot,workflow,document,voice,lead,content}.png,
                              avatar{1,2,3}.png
  admin/index.html          ← admin login + dashboard SPA
  admin/admin.css  admin/admin.js
  backend/app.py            ← Flask app: static hosting + public API + admin API + auth + automation
  data.db                   ← SQLite, auto-created & seeded on first run
  README.md  .env.example
```

## 2. DESIGN SYSTEM (public site AND admin — same tokens)
- Colors: bg #0a0e1a; alt sections #060a18; cards = linear-gradient(180deg, rgba(255,255,255,.045), rgba(255,255,255,.02)) on #101631; borders rgba(140,165,255,.14); text #e8ecf8; dim #9aa6c8; accents: cyan #00e5ff, violet #7c4dff (gradient 120deg for primary CTAs/gradient text).
- Font: Inter, -apple-system, "Segoe UI", Roboto stack. Radius 18px cards. Container min(1200px, 100% − 3rem), narrow 820px. Section padding 5.5rem 0.
- Hero: full-bleed background image with dark overlay gradient, 88vh min-height, glassmorphism sticky nav (backdrop blur 14px, rgba(8,12,26,.72)), pulse-dot badge.
- Breakpoints: 1024 / 880 / 600 px. Responsive: nav→hamburger; services/case/pricing grids 3→2→1 col; steps 4→2→1 col; form rows stack.
- Motion: IntersectionObserver reveal (translateY 28px + fade, .7s); respect prefers-reduced-motion.
- Buttons: pill radius 999px; .btn-primary = cyan→violet gradient bg, #041018 text, glow shadow; .btn-ghost = transparent + hairline border.
- All images: dark navy + cyan/violet, cinematic, gradient meshes/neural-network motif; no text baked into artwork.

## 3. PUBLIC SITE — sections (all content data-driven from GET /api/public/content)
1. Sticky nav: logo mark + "AI Automation Services", links (Services/Process/Results/Pricing/FAQ), primary CTA "Book Free Audit", hamburger on mobile.
2. Hero: badge "● 140+ automations deployed · 3.2× average ROI"; H1 = "Stop paying humans to do" + gradient "robot work."; sub-copy; dual CTAs ("Book Your Free Automation Audit →", "See case studies"); stats row: 20+ hrs saved/client/week · 3.2× first-year ROI · 14 days audit→pilot.
3. Trust strip: "Trusted by teams at" + 5 names (Meridian Dental Group, Northgate Realty, Vistro Logistics, Brightpath Legal, Harbor & Main HVAC) — comma-separated from settings.
4. Services — kicker "What we build", H2 "Six automation systems, fixed scopes, fixed prices." Cards (icon, title, 2-line blurb, price + price sub-line):
   AI Chatbots & Assistants ($3,500 setup + $500/mo) · Workflow Automation ($4,500/flow) · Document AI & Extraction ($5,000/doc type) · Voice & Phone Agents ($6,000 + minutes) · Lead Research & Enrichment ($1,800/mo per 500 leads) · Content Repurposing Engine ($2,200/mo, 8 pieces/episode).
5. Process — kicker "How it works", H2 "Audit → Pilot → Rollout → Maintain": pipeline illustration image + 4 numbered step cards (Audit wk 1 ROI map; Pilot wks 2–3 live build; Rollout wks 3–6 train+SOP; Maintain ongoing, flat retainer).
6. Case studies — kicker "Proof, not promises", metric-first cards with avatar, name, role:
   "68% fewer no-shows" (Sarah Malik, Ops Director, Meridian Dental Group — 9 clinics) · "3.1× lead-to-close speed" (Jamie Rodriguez, Head of Sales, Northgate Realty — 240 agents) · "$214K saved in invoice errors/yr" (Arjun Kapoor, CFO, Vistro Logistics — 3PL, 1,200 FTE).
7. Pricing — kicker "Pricing", H2 "Start with one workflow. Scale what pays back." 3 cards: Starter $4,500 one-time (1 pilot, 2 integrations, training, 30d support) · Growth $9,500 setup + $1,500/mo (3 automations, monitoring+recovery, dedicated engineer, quarterly ROI report, 4-hr SLA) — FEATURED (glow border, "Most popular" badge) · Enterprise Custom annual (unlimited, on-prem/private cloud, DPA/security, embedded pod, SLA uptime).
8. FAQ — kicker "Questions", accordion (custom JS, aria-expanded, first open): 5 objections (freelancer vs us; what the audit includes; time-to-ROI; security/DPA/zero-retention; what happens when it breaks).
9. CTA band — aurora background image + dark overlay, H2 "Get your free Automation Audit", 45-min pitch, lead form: name*, work email*, company*, team size select*, bottleneck textarea (optional). Posts JSON to /api/leads; inline success/error note; submit button loading state.
10. Footer: logo + blurb; columns Company / Contact (hello@ai-automation-services.io, +1 (800) 555-0134) / Legal; base row © year + "Team login" link to /admin.

## 4. BACKEND (backend/app.py) — Flask, single file, SQLite
- ROOT = project root; DB_PATH = env DATABASE or ROOT/data.db. Static: GET / → index.html; GET /admin → admin/index.html; GET /<path> serves files under ROOT (path-traversal guarded, api/ prefix excluded).
- Auto `seed()` on import: CREATE TABLE IF NOT EXISTS …; insert default admin (env ADMIN_EMAIL/ADMIN_PASSWORD, defaults admin@ai-automation-services.io / Admin@1234) hashed PBKDF2-HMAC-SHA256 200k iters + per-user salt; insert all default settings, 6 services, 3 plans (features as JSON), 5 FAQs, 3 case studies.
- Settings table = all editable site copy (keys: hero_line1, hero_highlight, hero_sub, stat_hours(+label), stat_roi(+label), stat_days(+label), trust_logos, section_kicker, section_title, cta_title, cta_sub, contact_email, contact_phone, automation_webhook, auto_ack).
- Tables: settings(key PK,value) · admins(id,email UNIQUE,password_hash,salt) · services(id,icon,title,blurb,price,price_sub,sort,active) · plans(id,name,tagline,price,price_suffix,features JSON,featured,cta,sort,active) · faqs(id,question,answer,sort,active) · case_studies(id,metric,metric_label,quote,name,role,avatar,sort,active) · leads(id,name,email,company,team,bottleneck,status DEFAULT 'new',notes DEFAULT '',value REAL DEFAULT 0,source DEFAULT 'website',created_at,updated_at) · activity(id,ts,message,lead_id) · email_queue(id,ts,to_email,subject,body,status,error) · automation_log(id,ts,kind,detail,status).

### Public API
- GET /api/public/content → {settings, services[], plans[] (features parsed), faqs[], case_studies[]} (active=1 only, ordered by sort,id).
- POST /api/leads {name,email,company,team,bottleneck} → validate (name/company required, email regex ^[^@\s]+@[^@\s]+\.[^@\s]{2,}$, length caps) → INSERT lead (status 'new', ISO-8601 UTC timestamps) → log activity → RUN AUTOMATION → 201 {ok, lead_id}. Automation failures must NEVER fail the request.

### Automation on new lead (real, not simulated)
1. POST the full lead payload ({event:'lead.created', lead:{id,name,email,company,team_size,bottleneck,created_at,source}}) as JSON to settings.automation_webhook, header Content-Type: application/json, timeout 8s (urllib). Log result in automation_log ("skipped" if no URL set; "ok"/"error" otherwise).
2. If settings.auto_ack == '1': build a short acknowledgement email ("Hi {name}, thanks… I'll come back within one business day with 5–8 ranked opportunities and a ~14-day pilot proposal…"). If env SMTP_HOST is set: send via smtplib (STARTTLS, port SMTP_PORT default 587, optional SMTP_USER/SMTP_PASS, From = SMTP_FROM or admin email) and record 'sent' in email_queue; else record 'queued' with error note. Log to automation_log either way.

### Auth (session cookie)
- POST /api/admin/login {email,password} → constant-time compare (hmac.compare_digest) on PBKDF2 digest; in-memory rate limit 10 fails/10 min/IP → 429. On success: permanent session (HttpOnly, SameSite=Lax, 12h), keys admin_id/admin_email; log activity.
- POST /api/admin/logout · GET /api/admin/me → {authenticated, email?} (401 if not).
- @admin_required decorator on every /api/admin/* route → 401 {error:'auth_required'} otherwise.

### Admin API (all JSON, all @admin_required)
- GET /api/admin/dashboard → {total_leads, new_this_week (created_at ≥ now−7d), won, pipeline_value = SUM(value) where status in (new,contacted,qualified), by_status{status:count}, recent_leads(6), recent_activity(8)}.
- GET /api/admin/leads?status=&q= (filter + case-insensitive search over name/company/email/bottleneck, limit 500) · GET /api/admin/leads/<id> · PUT /api/admin/leads/<id> {status?, value?, notes?} (status ∈ new|contacted|qualified|won|lost; coerce value float; log status changes) · DELETE /api/admin/leads/<id> · POST /api/admin/leads/<id>/resend-ack.
- Generic CRUD at /api/admin/<resource> for resource ∈ {services, plans, faqs, case_studies}: GET list · POST create · PUT /<id> update (partial; plans accept features as list or newline string) · DELETE /<id>. Whitelist fields per resource; coerce ints/bools; active flag = 1/0.
- GET/PUT /api/admin/settings (only whitelisted EDITABLE_SETTINGS keys; value stored as string; PUT logs changed keys).
- GET /api/admin/automation/log → {log (60), emails (60, id,ts,to_email,subject,status,error), webhook_configured bool, smtp_configured bool} · POST /api/admin/automation/test-webhook → POST {event:'test.ping', sent_at, message} to configured URL (8s timeout); 400 if unset; 502 with error message on failure; logs result.
- GET /api/admin/activity → latest 100 activity rows.

## 5. ADMIN DASHBOARD (/admin) — SPA, same design tokens, noindex
- Login card (logo, email, password, inline error). Hidden #appView shown after /api/admin/me succeeds.
- Layout: fixed 264px sidebar (logo+title, nav buttons: 📊 Dashboard · 📥 Leads (+pill showing #new) · 🧩 Services · 💳 Pricing · ❓ FAQs · 🏆 Case Studies · ⚙️ Site Settings · 🤖 Automation) + "↗ View live site" + Sign out. Main area max 1200px. Mobile ≤1024px: sidebar stacks horizontally, stat grid 2-col.
- DASHBOARD: 4 KPI cards (Total leads / New this week / Won / Open pipeline $) · panel "Leads by status" (animated horizontal bars, cyan→violet gradient) · "Recent activity" list · "Latest leads" table (row click → lead modal).
- LEADS: status filter pills (All/New/Contacted/Qualified/Won/Lost) + debounced search · table: Received, Name+email, Company, Team, Bottleneck (truncated, title attr), Value $ (inline number input, saves on change), Status (inline <select>, saves on change), actions (✎ open / 🗑 delete w/ confirm). Lead detail modal: meta line, status select, deal value, internal notes textarea, bottleneck quote, buttons: "✉ Resend acknowledgement", Delete, Save.
- SERVICES/PRICING/FAQS/CASE STUDIES: table + "+ Add" button; generic editor modal built from a JS field config (icon, title, blurb textarea, price, price_sub, sort, active checkbox / plans: features = textarea one-per-line, featured checkbox, cta / avatar image-path text field). Save → POST/PUT, toast "Saved. Live on the site now.", list refreshes. Delete = confirm + DELETE. Rows have live/hidden pill.
- SITE SETTINGS: two-column form generated from field list mapping 1:1 to settings keys (incl. automation_webhook text input and auto_ack checkbox). "Save changes" → PUT, toast. Everything here is visible on the public homepage instantly.
- AUTOMATION tab: explainer (4 steps on each submission) · Webhook URL input + Save + "Send test event" (button spinner, toast with HTTP status) · live "Automation log" table (ts/kind/detail/status) · "Email queue" table + SMTP status hint (configured SMTP_* vs queued-locally message).
- Toast notifications top-right; all user content HTML-escaped; all fetches send credentials:'same-origin'; 401 anywhere → bounce to login.

## 6. IMAGES (generate locally — Pillow or equivalent; no stock URLs)
hero.jpg 1920×1080: dark navy gradient + luminous cyan/violet neural-network mesh, flowing particle streams, glass UI panels, cinematic, no text. workflow.jpg 21:9: horizontal 4-stage glowing pipeline (audit magnifier → pilot rocket → rollout gears → maintain loop), no text. cta-bg.jpg: dark aurora ribbons, very low brightness. logo.png: hexagonal orbital mark (cyan ring + violet ring + glowing core), transparent. icon-*.png 512²: rounded-navy tile + cyan/violet line-glyphs (chatbot, pipeline nodes, document, mic, target/dart, play-orbit). avatar{1,2,3}.png 256²: gradient-circle initials avatars (SM, JR, AK).

## 7. SECURITY & HONESTY RULES
- Hash passwords (PBKDF2, per-user salt); never store plaintext; SECRET_KEY from env or auto-generated into chmod-600 .secret_key; session HttpOnly+SameSite=Lax; keep secrets (data.db, .secret_key, .env) out of any zip/git; admin API is same-origin JSON only (no CORS headers); path-traversal guard on static route; rate-limit login.
- NEVER claim an email was sent when SMTP is not configured — status must read 'queued'. NEVER invent real-world metrics: demo client names/numbers must look plausible but are sample data; README must say so and how to replace them.
- "Real automation" = DB persistence + HTTP webhook + (SMTP or visible queue). Do not fake third-party delivery.

## 8. ACCEPTANCE TESTS (all must pass before you finish)
1. `python3 backend/app.py` → 200 on /, /admin, /css/style.css, /js/main.js, /api/public/content (≥6 services, 3 plans, 5 FAQs, 3 case studies).
2. POST /api/leads with valid data → 201 {lead_id}; new lead appears in dashboard KPIs and Leads list with status 'new'; automation_log shows webhook 'skipped' and email 'queued' (when SMTP/webhook unset).
3. POST /api/leads with bad email → 400; /api/admin/dashboard without login → 401; login with wrong password → 401 (and after 10 tries → 429).
4. PUT a lead status/value via API → dashboard reflects it; PUT settings hero_highlight → public API reflects it; CRUD a temp service add→edit→delete → all 200/201.
5. Admin UI: login → every tab loads without console errors; add/edit/delete a FAQ; toggle a service's "Visible on site" → disappears from public API.
6. Mobile 375px: nav hamburger works; grids stack; form usable.

## 9. DELIVERABLES
- All files in §1, README.md (setup, default creds + how to change, env table incl. SMTP_* and DATABASE/SECRET_KEY/PORT, deploy notes with TLS, "what's real vs demo" section, security caveats) and .env.example.
- After tests pass, produce a zip of the project excluding data.db, .secret_key, .env, __pycache__.

## 10. OPTIONAL MODULES (build only if asked)
CSV export of leads · email-to-owner on every new lead · Telegram/Slack alert via the webhook · Postgres swap · multiple admin users with roles · audit log for content edits."""

---

## How to use this prompt
- **Recreate the whole app:** paste the block into Cursor/Claude and answer clarifying questions with "follow the spec exactly".
- **New niche:** replace section 3 names/prices/copy (e.g., "AI Automation for Dental Clinics") — everything else stays valid.
- **Already have the repo?** Paste only sections 4–8 to rebuild/fix backend or admin; keep your images.
- **v0/Bolt-style generators:** use sections 2 + 3 (frontend only), then let the backend section guide any server you generate separately.
- If anything in the generated output fails an acceptance test in §8, paste the failing test back and say "fix only this; do not change passing behavior".

## Companion prompts
See `PROMPTS.md` (image prompts, copy prompts) and `WIREFRAMES.md` (layout). For the live version of this app, the working code is in `backend/app.py` — treat this prompt as the spec and that file as the reference implementation.
