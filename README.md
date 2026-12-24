# AI Automation Services — marketing site + client operations platform

A complete, data-driven marketing site with a multi-tenant client portal, CRM,
bookings, projects, support, workflow automation, AI agents with retrieval,
document AI, integrations, Stripe billing/credits, and an admin control panel.

Everything runs from **one Python process on one port** using **Flask + SQLite**
and vanilla HTML/CSS/JS. No frontend build step, no CDN, no Redis, no paid
dependency is required to boot it.

The guiding rule throughout the app: **never show a result the backend has not
actually produced.** Unconfigured providers return an explicit
`setup_required` response, queued email stays `queued`, and unverified case
studies stay hidden from public pages.

---

## Stack

| Layer | Choice |
|---|---|
| Backend | Python 3 + Flask (one external dependency) |
| Storage | SQLite (`data.db`, created and migrated on boot) |
| Frontend | Server-rendered Jinja templates + vanilla CSS/JS |
| Jobs | Durable SQLite queue + daemon worker thread |
| AI | Optional OpenAI-compatible chat/embeddings over stdlib `urllib` |
| Billing | Stripe REST API + manual webhook signature verification |
| Email | SMTP (stdlib `smtplib`); queue when unconfigured |
| WhatsApp | Optional Meta WhatsApp Cloud API |

---

## Quick start

```bash
pip install flask tzdata certifi
python backend/app.py
```

`tzdata` supplies time-zone data for the Scheduling app on Windows (Linux and macOS
already ship it). `certifi` is optional: the SEO crawler retries with its CA bundle when
the Windows certificate store is missing a root (verification is never turned off).

On Linux/macOS, `python3 backend/app.py` also works. The server binds `0.0.0.0`
and listens on `PORT` (default `8000`).

| URL | What it is |
|---|---|
| <http://localhost:8000/> | Public marketing site |
| <http://localhost:8000/portal> | Client portal (login required) |
| <http://localhost:8000/admin> | Admin dashboard |
| <http://localhost:8000/widget.js> | Embeddable chat widget script |

### Default admin credentials

- Email: `admin@ai-automation-service.io`
- Password: `Admin@1234`

Change these before exposing the app:

```bash
ADMIN_EMAIL='you@company.com' ADMIN_PASSWORD='a-long-unique-password' python backend/app.py
```

The admin account is seeded only when the admin table is empty. The default
password is a development convenience — do not ship it to a public deployment.

---

## Public routes

```
/                        Home
/services                Services index
/services/<slug>         Service detail
/how-it-works            Process / how it works
/solutions               Solution tracks
/workflow-templates      Public workflow template library
/templates               Alias of /workflow-templates
/pricing                 Plans and pricing
/about                   About
/case-studies            Case studies (verified entries only)
/faq                     FAQ
/contact                 Contact form
/book                    Book a consultation
/book-consultation       Alias of /book
/login                   Client login
/register                Client registration
/accept-invite           Accept a workspace invitation
/reset-password          Password reset / magic link
/privacy                 Privacy policy
/terms                   Terms of service
/portal                  Client portal shell (redirects to /login when signed out)
/admin                   Admin dashboard
/sitemap.xml             Generated sitemap
/robots.txt              Generated robots file
/widget.js               Embeddable chat widget
```

---

## Platform modules

### Public site
- Content driven entirely from SQLite and editable from `/admin` (services,
  plans, FAQs, case studies, site settings).
- Real booking availability, service requests, workflow templates, and a
  chat-widget config endpoint.
- Server-rendered SEO metadata, Open Graph/Twitter tags, JSON-LD, icon sprite.

### Authentication and multi-tenancy
- Register, login, logout, password change, forgot/reset password, email
  verification, magic-link login, Google OAuth (when configured).
- Every registration creates an organization, an owner membership, a trial
  subscription, and an initial credit balance.
- Roles inside a workspace: `owner`, `admin`, `member`, `client`, `viewer`.
- Invitations, role changes, member removal, ownership transfer.
- All portal data is scoped by org membership; admin APIs are session-gated.

### Client portal (`/portal`)
- **Overview** — live counts, active projects, recent requests, next booking,
  notifications, credit ledger.
- **Requests & quotes** — submit service requests, track status, accept/reject
  quotations (accepting creates a project).
- **Projects** — milestones, approve completed milestones, message threads,
  downloadable deliverables.
- **Document AI** — upload PDF/DOCX/TXT, extract structured fields with the LLM,
  download results as CSV.
- **AI agents** — list workspace agents and test them.
- **Bookings** — view and cancel consultations.
- **Support** — open tickets, reply, track status and priority.
- **Billing & credits** — plan, balance, usage ledger, invoices, Stripe checkout
  and billing portal (or explicit setup-required messaging).
- **Team** — invite/remove members, change roles, transfer ownership.
- **Settings** — profile, password, notification preferences.

### Admin (`/admin`)
Grouped navigation with these working views:

- **Clients / Users** — search, edit role/status, delete.
- **Organizations** — plan, credits, subscription, delete workspace and all of
  its records and stored files.
- **Bookings** — status pipeline and notes.
- **Requests** — status pipeline, send quotations.
- **Projects** — create/edit projects, milestones, messages, file uploads.
- **Support** — reply to tickets, set status/priority.
- **Document AI** — upload documents, inspect extraction, download CSV.
- **AI Agents** — create/edit agents, upload knowledge documents, test, inspect
  conversations, configure domain allow-lists and widget color.
- **Workflows** — linear node builder with validation, publish, run, run logs,
  human-approval steps, webhook secret rotation.
- **Integrations** — save encrypted credentials, run a live connection test,
  disconnect.
- **Billing** — plan/subscription edits, credits, recorded usage and revenue.
- **Audit / Health** — audit log, database and uploads checks.
- **Templates** — edit the public workflow template library.
- **Leads / WhatsApp / Skills / Legacy workflows / Reviews** — the original
  automation console remains available.
- **Services / Plans / FAQs / Case studies / Site Settings / Automation** — the
  original content CRUD remains available.

### Workflow engine
- Node types: manual/webhook/schedule/form triggers; AI generate/classify/extract;
  HTTP request; webhook dispatch; Slack send; email send; CRM lead create;
  notification create; condition; JSON transform; human approval.
- Real execution through the durable job queue with per-step logs.
- Incoming webhooks at `POST /api/v1/webhook/<flow_id>` with
  `X-Webhook-Secret` or `X-Signature: sha256=...`; bad secrets are rejected.
- Run endpoints return **202 queued** by design; poll
  `/api/admin/platform/runs/<id>` for completion.

### AI agents and retrieval
- Per-agent instructions, model, temperature, color, allowed domains.
- Knowledge upload → text extraction → chunking → optional embeddings.
- `/api/chat` and `/api/chat/stream` answer only from retrieved context.
- Without an LLM key the endpoint returns `setup_required` — it never invents
  an answer.
- The public widget loads its config first and reports domain/limit/setup errors
  instead of faking a reply.

### Document AI
- Accepts PDF, DOCX, TXT, CSV, JSON within the size limit.
- Extracts text, asks the configured LLM for structured JSON, stores confidence
  and errors, and exports CSV.
- Stores files under `uploads/` and serves them only through authorized routes.

### Billing and credits
- Plans: Starter, Growth, Enterprise (Stripe price IDs configurable).
- Stripe Checkout, billing portal, invoice listing, webhook processing.
- Manual webhook signature verification with a 5-minute timestamp tolerance.
- Credit ledger with admin adjustments; usage events recorded honestly.

### Workspace apps (`/apps`)

Nine tools, built natively into this Flask app and modelled on well-known open-source
projects (no code copied, no Docker). Every tool is org-scoped, uses the same login,
roles and credit ledger, and lives in `backend/suite/` (API) + `backend/templates/apps/`
+ `js/apps/` (UI). Open the hub at `/apps`.

| Tool | URL | Modelled on | What works |
|---|---|---|---|
| Inbox | `/apps/inbox` | Chatwoot | Website live-chat widget + API channel, conversations (open / pending / snoozed / resolved), assignees, priorities, labels, private notes, canned replies (`/`), contacts, reports, AI reply suggestions and summaries, outbound email conversations |
| Scheduling | `/apps/scheduling` | Cal.com / Cal.diy | Public profile `/meet/<slug>`, event types (duration, buffers, notice, limits, confirmation), weekly availability with date overrides and time zones, Jitsi links, booking / reschedule / cancel pages, `.ics`, double-booking lock |
| Projects | `/apps/projects` | OpenProject | Projects, hierarchical work packages (task / feature / bug / milestone / epic / phase), table, Kanban board (drag-drop), Gantt (drag to reschedule), activity + comments, time tracking, overview, CSV export |
| Docs | `/apps/docs` | AppFlowy | Nested pages, block editor (`/` menu, markdown shortcuts, headings, lists, to-dos, toggles, callouts, code, images, drag to reorder), databases with grid + board views, favourites, trash, search, public read-only links `/d/<token>`, Markdown export, AI writing |
| Images | `/apps/images` | ComfyUI | Text-to-image on your ComfyUI server (checkpoints, samplers, schedulers, seed, CFG, steps, batch) or an OpenAI image API; custom ComfyUI API-format workflows with `{{placeholders}}` and a node-graph viewer; gallery, favourites, reuse settings |
| Voice | `/apps/voice` | VoiceStudio | Text-to-speech through VoiceStudio's ElevenLabs-compatible API or OpenAI, voice picker with stability / similarity / style / speed, voice cloning (upload or record, explicit consent required), history with download |
| Dictation | `/apps/dictation` | OpenWhispr | Live in-browser speech recognition or Whisper transcription (record or upload), `Ctrl+Shift+Space`, custom dictionary, AI clean-up (clean / email / notes / bullets / formal / translate / custom), searchable history |
| SEO | `/apps/seo` | Open-SEO | Built-in site crawler (robots.txt, sitemap, broken links, 26 checks, score), single-page analyzer, AI meta suggestions, keyword research, rank tracking and backlinks via DataForSEO |
| Recorder | `/apps/recorder` | Cap | Screen + camera bubble + mic + tab/system audio recording in the browser, share link created before recording, chunked upload while recording, pause / resume, library, uploads up to 500 MB, public player `/r/<token>` with timestamped comments and reactions, AI transcript + summary |

Embed the Inbox chat widget on any site (the snippet with your token is in Inbox → Settings):

```html
<script src="https://your-domain.example/inbox-widget.js" data-inbox="CHANNEL_TOKEN" async></script>
```

Local AI servers are connected over HTTP from **Admin → Integrations**:

- **ComfyUI** — run ComfyUI (default `http://127.0.0.1:8188`) and enter that URL.
- **VoiceStudio** — run it and enter its ElevenLabs-compatible base URL, e.g. `http://127.0.0.1:3900/elevenlabs`.
  Any ElevenLabs-compatible server (or ElevenLabs itself with an API key) also works.
- **Speech-to-text** — any OpenAI-compatible `/audio/transcriptions` endpoint (OpenAI Whisper,
  faster-whisper-server, whisper.cpp server). Falls back to the OpenAI key when left empty.
- **DataForSEO** — API login + password for keyword, ranking and backlink data.

Credit costs: AI calls by tokens (as elsewhere), ComfyUI image 1 / OpenAI image 8, speech 1 per
500 characters, transcription 1 per started minute, keyword ideas 2, rank check 1 per keyword,
backlinks 2. The SEO crawler, scheduling, inbox, projects and docs are free.

---

## Setup-required capabilities

The app boots and is fully navigable without any credentials. Features that need
a provider show a clear setup state until configured.

| Capability | What is required | Without it |
|---|---|---|
| AI replies, RAG, extraction | `LLM_API_KEY` (OpenAI-compatible) | `setup_required` / no fake answer |
| Real email | `SMTP_HOST` + credentials | Email is stored as `queued` |
| Resend integration test | `RESEND_API_KEY` | Integration stays `configured` / test fails honestly |
| Stripe checkout | `STRIPE_SECRET_KEY` + plan price IDs | `setup_required` |
| Stripe webhooks | `STRIPE_WEBHOOK_SECRET` | Webhook signature check fails closed |
| Google login | `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` | Google button reports unconfigured |
| WhatsApp delivery | `META_ACCESS_TOKEN` + `META_PHONE_NUMBER_ID` | Outbound stays `queued` |
| Slack workflow step | Slack webhook URL | Step fails with a real error |
| Images (ComfyUI) | `COMFYUI_URL` or Admin → Integrations → ComfyUI | `setup_required`; OpenAI images still work if a key exists |
| Voice (TTS, cloning) | `VOICESTUDIO_URL` (+ optional `VOICESTUDIO_API_KEY`) | `setup_required`; OpenAI TTS still works if a key exists |
| Dictation (Whisper), recorder transcripts | `STT_BASE_URL` or `LLM_API_KEY` | Live browser dictation still works |
| SEO keywords, rankings, backlinks | `DATAFORSEO_LOGIN` + `DATAFORSEO_PASSWORD` | `setup_required`; the crawler and analyzer still work |
| Public deployment | HTTPS proxy, strong `SECRET_KEY`, changed admin password | Development only |

Credentials saved in **Admin → Integrations** are encrypted at rest with a
dependency-free HMAC-SHA256 keystream (`v1:` format). For production, move them
to a managed secrets vault / KMS. An integration is marked `configured` on save
and only becomes `connected` after a successful live test.

> Note: Resend is available as an integration and connectivity test, but
> transactional email delivery uses SMTP. Enabling `RESEND_API_KEY` alone does
> not change the delivery path.

---

## Embed the chat widget

1. Create an agent in **Admin → AI Agents** and set it active.
2. Copy its public ID.
3. Add this before `</body>` on any external site:

```html
<script src="https://your-domain.example/widget.js"
        data-agent="PUBLIC_AGENT_ID" async></script>
```

Optional domain restrictions are configured per agent. If no LLM key is
configured, the widget shows the setup message rather than a canned answer.

---

## Environment variables

All variables are optional. Prefer your process manager or hosting provider for
secrets.

| Variable | Purpose | Default |
|---|---|---|
| `ADMIN_EMAIL` | Admin login email on first seed | `admin@ai-automation-service.io` |
| `ADMIN_PASSWORD` | Admin password on first seed | `Admin@1234` |
| `SECRET_KEY` | Flask session signing key | auto-generated into `.secret_key` |
| `DATABASE` | SQLite database path | `./data.db` in the project root |
| `PORT` | HTTP port | `8000` |
| `PUBLIC_URL` | Public address used for links in emails. **Set this on a live site**; without it only localhost links are filled in | unset |
| `TRUST_PROXY` | `1` reads the visitor IP from `X-Forwarded-For` (only behind your own reverse proxy) | unset |
| `COOKIE_SECURE` | `1` requires HTTPS for session cookies | unset (off) |
| `DISABLE_WORKER` | `1` disables the background job worker | unset (worker runs) |
| `SMTP_HOST` | SMTP server; unset means email is queued | unset |
| `SMTP_PORT` | SMTP port | `587` |
| `SMTP_TLS` | `0` disables STARTTLS | `1` |
| `SMTP_USER` / `SMTP_PASS` | SMTP credentials | unset |
| `SMTP_FROM` | Sender address | `ADMIN_EMAIL` |
| `META_APP_SECRET` | Verifies `X-Hub-Signature-256` webhooks | unset |
| `META_VERIFY_TOKEN` | Meta webhook verification token | DB setting, default `ai-automation-verify-token` |
| `META_ACCESS_TOKEN` | WhatsApp Cloud API bearer token | DB setting |
| `META_PHONE_NUMBER_ID` | WhatsApp Cloud API phone number ID | DB setting |
| `LLM_API_KEY` | OpenAI-compatible API key | unset (no AI replies) |
| `LLM_BASE_URL` | OpenAI-compatible base URL | `https://api.openai.com/v1` |
| `LLM_MODEL` | Chat model | `gpt-4o-mini` |
| `LLM_EMBEDDING_MODEL` | Embedding model | `text-embedding-3-small` |
| `LLM_ALLOW_LOCAL` | `1` allows an `http://localhost` LLM base URL | unset |
| `ANTHROPIC_API_KEY` | Anthropic key for the Anthropic integration | unset |
| `RESEND_API_KEY` / `RESEND_FROM` | Resend integration credentials | unset |
| `STRIPE_SECRET_KEY` | Stripe API secret | unset |
| `STRIPE_PUBLISHABLE_KEY` | Stripe publishable key | unset |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret | unset |
| `STRIPE_MODE` | `test` or `live` label | unset |
| `STRIPE_PRICE_STARTER` | Stripe price ID for Starter | unset |
| `STRIPE_PRICE_GROWTH` | Stripe price ID for Growth | unset |
| `STRIPE_PRICE_ENTERPRISE` | Stripe price ID for Enterprise | unset |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google OAuth login | unset |
| `SLACK_WEBHOOK_URL` | Default Slack webhook for workflow steps | unset |
| `ALLOW_LOCAL_WEBHOOKS` | `1` allows localhost webhook targets (development only) | unset |
| `COMFYUI_URL` | ComfyUI server for the Images app | unset |
| `VOICESTUDIO_URL` / `VOICESTUDIO_API_KEY` / `VOICESTUDIO_MODEL` | ElevenLabs-compatible TTS server (VoiceStudio) | unset / unset / `eleven_multilingual_v2` |
| `STT_BASE_URL` / `STT_API_KEY` / `STT_MODEL` | OpenAI-compatible speech-to-text (Whisper) | falls back to `LLM_BASE_URL` + `LLM_API_KEY`, model `whisper-1` |
| `DATAFORSEO_LOGIN` / `DATAFORSEO_PASSWORD` | DataForSEO API for keywords, rankings, backlinks | unset |

`UPLOAD_DIR` is not configurable: uploads live in `<project root>/uploads/` and
are created on boot.

---

## Data, schema, and boot behavior

- `backend/app.py` creates the original tables and app settings, then calls
  `saas.register(app, ctx)`.
- `backend/saas.py` creates all platform tables with `CREATE TABLE IF NOT EXISTS`.
- Additive migrations run on every boot (for example the `case_studies.verified`
  and `flow_defs.webhook_secret` columns); no manual migration step is needed.
- The worker thread starts with the app unless `DISABLE_WORKER=1`.
- Seeding is idempotent: seeded content is only inserted when a table is empty.
- Seeded case studies default to `verified = 0`, so they are **not** shown on the
  public site until you verify them in the admin panel.
- Deleting an organization removes its children in dependency order and deletes
  stored upload files from disk. User accounts are retained unless deleted
  separately.

To reset everything, stop the app and delete `data.db` (and optionally
`uploads/`). The next boot reseeds content.

---

## Honesty and safety rules

These are deliberate product rules, not placeholders:

- No fabricated customers, testimonials, metrics, executions, deliveries, or AI
  answers.
- Unverified case studies are hidden from public pages.
- Missing provider credentials return `setup_required` with the missing keys.
- Email/WhatsApp messages without a provider remain `queued`, never `sent`.
- Stripe actions without keys return `setup_required`; webhooks without a secret
  are rejected.
- Integrations stay `configured` until a live test succeeds.
- Platform AI endpoints return `setup_required` when no key is configured. The
  legacy lead-automation rule fallback is clearly low-confidence and gates sends
  to human review; it is not presented as a model answer.

---

## Security notes

- Passwords use PBKDF2-HMAC-SHA256 with per-user salts; login is rate-limited.
- Sessions are `HttpOnly`, `SameSite=Lax`, 12 hours. Set `COOKIE_SECURE=1`
  behind HTTPS.
- Multi-tenant isolation is enforced through memberships on every portal query.
- Admin APIs are JSON-only, session-protected, and emit no CORS headers.
- Integration secrets are encrypted at rest; API keys are never rendered back
  into the browser.
- WhatsApp webhooks verify HMAC SHA-256 when `META_APP_SECRET` is set
  (fail-closed).
- Stripe webhooks verify signatures and reject timestamps older than 5 minutes.
- Outbound webhook/HTTP targets reject localhost and private IPs unless
  `ALLOW_LOCAL_WEBHOOKS=1` (development only), mitigating SSRF.
- Static hosting blocks the database, `.secret_key`, `.env`, dotfiles,
  `backend/`, Python files, logs, and direct `/uploads/` access.
- Uploads are validated by extension and size, stored with random names, and
  served only through authorized routes.
- `data.db` contains PII and credential hashes. Do not commit or share it.

For a public deployment, terminate TLS at Nginx/Caddy, set a strong
`SECRET_KEY`, change the admin password, enable `COOKIE_SECURE=1`, back up the
database, and put access controls or SSO in front of `/admin`.

---

## API overview

### Public
```
GET  /api/public/content
GET  /api/public/templates
GET  /api/public/status
GET  /api/public/availability?date=YYYY-MM-DD
POST /api/bookings
POST /api/project-requests
POST /api/chat
POST /api/chat/stream
GET  /api/widget/config/<public_id>
POST /api/v1/webhook/<flow_id>
POST /api/webhooks/stripe
GET  /widget.js
```

### Auth
```
POST /api/auth/register            POST /api/auth/login
POST /api/auth/logout              GET  /api/auth/me
PUT  /api/auth/profile             POST /api/auth/password
POST /api/auth/forgot              POST /api/auth/reset
POST /api/auth/verify              POST /api/auth/resend-verify
POST /api/auth/magic-link          POST /api/auth/magic-login
POST /api/auth/invite/accept
GET  /api/auth/google              GET  /api/auth/google/callback
```

### Portal (session + org membership)
```
GET  /api/portal/overview
GET|POST /api/portal/requests
POST /api/portal/quotes/<id>/decision
GET  /api/portal/projects          GET /api/portal/projects/<id>
POST /api/portal/projects/<id>/messages
POST /api/portal/milestones/<id>/approve
GET|POST /api/portal/tickets       GET /api/portal/tickets/<id>
POST /api/portal/tickets/<id>/reply
GET  /api/portal/notifications     POST /api/portal/notifications/read
PUT  /api/portal/notifications/preferences
GET  /api/portal/members           POST /api/portal/invitations
PUT|DELETE /api/portal/members/<id>
DELETE /api/portal/invitations/<id>
POST /api/portal/transfer-owner
GET  /api/portal/bookings          POST /api/portal/bookings/<id>/cancel
GET  /api/portal/billing           POST /api/portal/billing/checkout
POST /api/portal/billing/portal    GET /api/portal/usage
GET  /api/portal/agents            POST /api/portal/agents/<id>/test
GET|POST /api/portal/extractions
GET  /api/portal/extractions/<id>/csv
GET  /api/files/project/<id>
```

### Admin
```
POST /api/admin/login              POST /api/admin/logout
GET  /api/admin/me                 GET  /api/admin/dashboard
... original admin CRUD: leads, services, plans, faqs, case_studies,
    settings, workspaces, whatsapp, flows, skills, workflows, reviews,
    automation, jobs, activity

GET  /api/admin/platform/users     PUT|DELETE .../users/<id>
GET  /api/admin/platform/orgs      PUT|DELETE .../orgs/<id>
POST .../orgs/<id>/credits
GET  /api/admin/platform/bookings  PUT .../bookings/<id>
GET  /api/admin/platform/requests  PUT .../requests/<id>
POST .../requests/<id>/quotes
GET|POST /api/admin/platform/projects
PUT|DELETE .../projects/<id>
POST .../projects/<id>/milestones | messages | files
GET  /api/admin/platform/files/<id>
GET  /api/admin/platform/tickets   PUT .../tickets/<id>
POST .../tickets/<id>/reply
GET|POST /api/admin/platform/extractions
GET  .../extractions/<id>/csv
GET|POST /api/admin/platform/agents
PUT|DELETE .../agents/<id>
POST .../agents/<id>/test
GET|POST .../agents/<id>/docs
DELETE /api/admin/platform/knowledge/<id>
GET  .../agents/<id>/conversations | conversations/<id>
GET  /api/admin/platform/integrations
PUT  .../integrations/<key>
POST .../integrations/<key>/test | disconnect
GET  /api/admin/platform/billing   PUT .../subscriptions/<org_id>
GET  /api/admin/platform/audit     GET .../health
GET  /api/admin/platform/templates PUT .../templates/<id>
GET|POST /api/admin/platform/flows
PUT|DELETE .../flows/<id>
POST .../flows/<id>/validate | run | rotate-secret
GET  .../flows/<id>/runs           GET .../runs/<id>
POST .../runs/<id>/cancel
GET  /api/admin/platform/approvals POST .../approvals/<id>
```

Flow runs and webhook triggers return `202 queued`; poll the run endpoint for
the final status.

---

## File map

```
backend/app.py                Flask app, original schema/routes/worker, page routes
backend/saas.py               platform schema, auth, portal, admin, flows, billing
backend/engine.py             plan acquisition, validation, execution
backend/skills.py             registered skills and executors
backend/llm.py                OpenAI-compatible adapter + rule fallback
backend/templates/            Jinja templates (public, portal, auth)
backend/suite/                workspace apps API (inbox, scheduling, pm, docs, images,
                              voice + dictation, seo, recorder) + shared helpers
backend/templates/apps/       workspace app pages and public share pages
js/apps/                      workspace app clients (core.js + one file per tool)
css/apps.css                  workspace app styles
backend/workflows/*.json      importable DAG examples
admin/index.html              admin shell
admin/admin.js                original admin logic
admin/platform.js             new platform admin modules
admin/admin.css               admin styles
css/site.css                  public + portal design system
js/site.js                    public interactions
js/portal.js                  portal client
js/widget.js                  embeddable chat widget
index.html / css/style.css    legacy static homepage (not served at /)
uploads/                      stored uploads (created on boot)
data.db                       SQLite database (created on first run)
.secret_key                   generated session key (do not commit)
.env.example                  environment variable template
```

To ship a clean copy, exclude `data.db`, `.secret_key`, `.env`, `uploads/`, and
`__pycache__/`.

---

## Verification

The platform was exercised with a 167-check API smoke suite against a temporary
database, covering every public page, authentication flow, portal module, admin
module, workflow path, webhook, integration, billing setup state, audit/health,
and deletion/cleanup behavior. It runs independently of the live `data.db`.

For a quick manual check:

```bash
python -m py_compile backend/app.py backend/saas.py
node --check admin/platform.js
```

Then open `/`, `/portal`, and `/admin` and confirm that unconfigured features show
setup states rather than fabricated data.
