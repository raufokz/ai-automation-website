# AI Automation

AI Automation is a full-stack AI automation SaaS built with **Next.js 15 (App Router)**, **TypeScript**, **Tailwind CSS**, **shadcn/ui-style primitives**, **MySQL/MariaDB (XAMPP)**, **Framer Motion**, **Recharts** and **React Flow**.

It ships with a complete product surface — marketing site, self-hosted auth (password, magic link, Google), dashboard, visual workflow builder, credit metering, chatbots with knowledge training, a live inbox, AI chat, email campaigns, CRM, AI agents, forms, bookings, projects, docs, tables, e-signature, media studio, SEO and website analytics, billing and workspace settings.

> **Important:** this app lives in `ai-automation-ai/`. The repository root also contains an unrelated Flask project; nothing outside this folder is required or modified.

---

## Table of contents

- [Two ways to run it](#two-ways-to-run-it)
- [Screens](#screens)
- [Tech stack](#tech-stack)
- [Quick start (XAMPP MySQL)](#quick-start-xampp-mysql)
- [Environment variables](#environment-variables)
- [Database setup and seed](#database-setup-and-seed)
- [Authentication](#authentication)
- [Credit system](#credit-system)
- [Plans and limits](#plans-and-limits)
- [Tools Hub](#tools-hub)
- [Stripe billing](#stripe-billing)
- [Scheduled email worker](#scheduled-email-worker)
- [API routes](#api-routes)
- [Project structure](#project-structure)
- [Testing checklist](#testing-checklist)
- [Deployment notes](#deployment-notes)
- [Honest limitations](#honest-limitations)

---

## Two ways to run it

### 1. Demo mode (zero configuration)

Leave the MySQL variables blank and run the app. Every page is fully navigable with seeded data and a **Demo data** badge in the sidebar.

- The login page shows an **Explore demo workspace** button.
- AI replies, workflow runs, agent tasks and lead scores are **clearly labelled simulations**.
- Created or edited entities persist in the browser through `localStorage` (`ai-automation.demo.*` keys), so refreshes keep your changes.
- Credits decrement locally and the 402 upgrade path is fully testable.

### 2. Connected mode (real MySQL)

Set `MYSQL_DATABASE` (plus host/user/password), run the schema and seed, and the app switches automatically:

- Real password, magic-link and Google sessions backed by MySQL.
- Data scoped to the signed-in workspace (`workspace_id` on every row).
- Server-side credit checks and an atomic ledger transaction.
- Groq, Gemini, OpenRouter, Ollama or OpenAI for AI nodes, chatbot replies, agent tasks and lead scoring.
- Any SMTP mailbox, Gmail or Brevo for email.
- Stripe Checkout + webhook for subscriptions.

Provider credentials are optional individually. If a capability is missing (for example no AI key), the API returns a readable `503`/`501` and **does not charge credits**.

---

## Screens

| Route | What it does |
| --- | --- |
| `/` | Marketing site with hero, feature grid, workflow visual, pricing and FAQ |
| `/login`, `/signup` | Password + magic link + Google sign-in |
| `/dashboard` | Overview: KPIs, usage chart, activity feed, recent workflows |
| `/dashboard/tools` | Tools Hub: every built-in tool, plus SEO audit and email outreach (Gmail/Brevo) |
| `/dashboard/chat` | Private AI assistant with saved conversations (1 credit per answer) |
| `/dashboard/inbox` | Take over website and Telegram chats from the bot |
| `/dashboard/forms` | Form builder with public links (`/f/:slug`), CRM, email and workflow actions |
| `/dashboard/bookings` | Booking pages with a public link and calendar invites |
| `/dashboard/projects`, `/dashboard/docs` | Task board and timeline; documents with share links |
| `/dashboard/tables` | Typed tables with search, sorting and CSV import/export |
| `/dashboard/sign` | Send a document for a simple electronic signature |
| `/dashboard/studio` | Screen recorder, image generation, voice-over and transcription |
| `/dashboard/web-analytics` | Page views, visitors and referrers for your own websites |
| `/dashboard/workflows` | Search/filter, create, duplicate, pause, delete |
| `/dashboard/workflows/[id]` | React Flow builder, node palette/settings, run logs, templates |
| `/dashboard/chatbots` | Chatbot inventory, plan-limit meter, create bot |
| `/dashboard/chatbots/[id]` | Playground, prompt/personality/model, knowledge upload, embed snippet |
| `/dashboard/email` | Campaigns, audience lists, templates, HTML preview, send/schedule |
| `/dashboard/crm` | Table + pipeline views, contact CRUD, stage moves, AI lead score |
| `/dashboard/agents` | Agent presets/tools, pause/resume, task runner with step trace |
| `/dashboard/integrations` | What is set up on this server and how to set up the rest |
| `/dashboard/analytics` | 7/14-day usage, credit chart, breakdown donut, CSV export |
| `/dashboard/billing` | Plan cards, usage meters, credit breakdown, invoices, checkout |
| `/dashboard/settings` | Workspace, profile, members/roles, email notifications, export, delete workspace |

Roles are enforced server-side: **owner** and **admin** can invite/remove members and perform destructive actions; **members** are read/use-only for workspace administration.

---

## Tech stack

- **Framework:** Next.js 15.5 App Router, React 19, TypeScript 5
- **Styling:** Tailwind CSS 3, custom dark indigo/violet theme, glassmorphism, Inter Variable
- **UI:** hand-written shadcn/ui-style primitives under `components/ui/` (Radix UI)
- **Animation:** Framer Motion
- **Charts:** Recharts
- **Flow builder:** `@xyflow/react` v12
- **Database:** MySQL/MariaDB via `mysql2` (XAMPP works out of the box)
- **Auth + sessions:** self-hosted — `scrypt` password hashing, HttpOnly session cookies, hashed session tokens, single-use magic links, optional Google OAuth
- **Validation:** Zod
- **Files:** `pdf-parse` for PDF knowledge-base ingestion
- **Email:** Brevo REST API + Gmail/custom SMTP via `nodemailer`
- **Billing:** Stripe REST API (no SDK) + manual webhook signature verification

---

## Quick start (XAMPP MySQL)

Requirements:

- **Node.js 18.17+** (20+ recommended) and npm
- **XAMPP** running MySQL/MariaDB (default `127.0.0.1:3306`, user `root`, empty password)

```powershell
# 1. Start MySQL from the XAMPP control panel, then:
cd ai-automation-ai
npm install

# 2. Configure the database connection
Copy-Item .env.example .env.local      # then edit if your MySQL credentials differ

# 3. Create the database + tables, then load the demo workspace
npm run db:setup
npm run db:seed

# 4. Run it
npm run dev
```

Open <http://localhost:3000> and sign in with the seeded owner:

```text
Email:    maya@acmegrowth.io
Password: Flowmind2026!
```

Production check:

```powershell
npm run typecheck
npm run build
npm start
```

> Use the production build for browser QA. The dev server's large unminified chunks can reset long-lived connections on some Windows setups.

If you prefer not to configure MySQL yet, rename/remove `.env.local` and the app falls back to demo mode.

---

## Environment variables

Copy [`.env.example`](.env.example) to `.env.local`. The app reads these:

| Variable | Purpose |
| --- | --- |
| `MYSQL_HOST` | MySQL host (default `127.0.0.1`) |
| `MYSQL_PORT` | MySQL port (default `3306`) |
| `MYSQL_USER` | MySQL user (default `root`) |
| `MYSQL_PASSWORD` | MySQL password (default empty — XAMPP default) |
| `MYSQL_DATABASE` | Database name (default `ai-automation`); setting it enables connected mode |
| `DATABASE_URL` | Optional `mysql://user:pass@host:port/db` alternative to the `MYSQL_*` vars |
| `MYSQL_CONNECTION_LIMIT` | Pool size (default `10`) |
| `NEXT_PUBLIC_APP_URL` | Public origin for OAuth redirects, Stripe URLs and invite links |
| `GROQ_API_KEY` / `GEMINI_API_KEY` | Free AI providers; one is enough for every AI feature |
| `OPENROUTER_API_KEY` / `OLLAMA_URL` / `OPENAI_API_KEY` | Other AI providers; `AI_PROVIDER` picks which is tried first |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | Server mailbox for sign-in links, bookings and campaigns |
| `TAVILY_API_KEY` | Full web search for agents (Wikipedia without it) |
| `PAGESPEED_API_KEY` | Page speed tests (free Google key, required for that tool) |
| `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_API_TOKEN` | Image generation on Cloudflare (Pollinations without it) |
| `BREVO_API_KEY` | Campaign + workflow email delivery and invite emails |
| `BREVO_SENDER_EMAIL` | Verified Brevo sender |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google OAuth sign-in |
| `STRIPE_SECRET_KEY` | Checkout + subscription API |
| `STRIPE_WEBHOOK_SECRET` | Webhook HMAC verification |
| `STRIPE_PRICE_PRO` / `STRIPE_PRICE_BUSINESS` | Stripe recurring price ids |
| `CRON_SECRET` | Bearer token for the campaign worker |

Never expose `OPENAI_API_KEY`, `BREVO_API_KEY`, `STRIPE_SECRET_KEY` or `CRON_SECRET` to the browser.

---

## Database setup and seed

Import `scripts/sql/schema.sql` once. Tables added after the first release (projects, docs, bookings, recordings and the rest) are created by the app itself the first time it needs them.

The SQL schema lives in [`scripts/sql/schema.sql`](scripts/sql/schema.sql) and is applied by `npm run db:setup`, which:

1. Creates the database if it does not exist (`utf8mb4`).
2. Applies every `CREATE TABLE IF NOT EXISTS` statement (safe to re-run).

`npm run db:seed` is idempotent: it deletes and recreates only the seeded workspace and demo users, so re-running always restores the same starting state. It never touches other databases such as `omnireferral` or `realty`.

Tables created (24):

- `users`, `sessions`, `magic_links`
- `workspaces`, `members`, `plans`, `subscriptions`, `credits_ledger`
- `workflows`, `workflow_runs`
- `chatbots`, `chatbot_documents`, `conversations`, `messages`, `document_chunks`
- `contacts`, `contact_lists`, `contact_list_members`
- `campaigns`, `email_sends`
- `agents`, `agent_tasks`
- `integrations`, `activities`

Seeded demo workspace: **Acme Growth Labs** on the **Pro** plan, plus six workflows, three chatbots, eight CRM contacts, four campaigns, three agents, integration rows, an activity feed and a month of credit usage. Only `maya@acmegrowth.io` has a password; the other seeded teammates can be claimed via a magic link.

---

## Authentication

Self-hosted on MySQL — no external auth vendor required.

- **Password:** `scrypt` with a per-user salt; stored as `scrypt$salt$hash`.
- **Sessions:** random 32-byte token stored in an `HttpOnly` `ai-automation_session` cookie. Only a SHA-256 hash is stored in `sessions`, with expiry and optional user-agent/IP. `Secure` is set automatically for `https` app URLs.
- **Magic links:** single-use, 15-minute tokens. If Brevo is configured the link is emailed. Without it the link is returned only under `npm run dev` (or `ALLOW_DEV_LINKS=1`); a production server answers that email is not configured.
- **Rate limits and passwords:** sign-in, sign-up and magic links are rate limited; users can change their password under Settings → Profile.
- **Google OAuth:** enabled when `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` are set. The redirect URI is `${NEXT_PUBLIC_APP_URL}/api/auth/google/callback`.
- **Middleware:** the Edge runtime cannot open MySQL sockets, so `middleware.ts` only checks that a session cookie is present. Every page/API route validates the session properly on the server. A forged cookie simply fails there.
- **New signups** automatically receive a Free workspace, owner membership and credit meter.

Routes:

| Method + route | Purpose |
| --- | --- |
| `POST /api/auth/signup` | Create account + workspace (Free) |
| `POST /api/auth/login` | Password sign-in |
| `POST /api/auth/magic-link` | Send / return a magic link |
| `GET /auth/confirm?token=…` | Verify a magic link, create session |
| `GET /api/auth/google/start` | Begin Google OAuth |
| `GET /api/auth/google/callback` | Complete Google OAuth |
| `POST /api/auth/signout` | Clear the session cookie |

---

## Credit system

Metered actions and costs (single source of truth: `lib/plans.ts`):

| Action | Key | Credits |
| --- | --- | --- |
| Chatbot message | `chatbot_message` | 1 |
| AI workflow node | `ai_node_run` | 5 |
| Agent task | `agent_task` | 10 |
| AI lead score | `ai_lead_score` | 2 |
| Embedding / document ingest | `embedding_job` | 3 |
| SEO audit | `seo_audit` | 3 |

Flow:

1. **Preflight** — the API checks the balance before any provider call.
2. **402** — if short, it returns `credits_exhausted` with `required` and `remaining`; nothing runs and nothing is charged.
3. **Execute** — only after the billable work succeeds does `consumeCredits()` write to the ledger.
4. **Ledger** — connected mode runs an atomic monthly transaction (`lib/db/credits.ts`) that locks the workspace's subscription row, resolves the active plan (or Free), and refuses an overspend.
5. **UI** — the sidebar meter and upgrade dialog react to the returned `creditsRemaining`.

Workflow runs preflight the total cost of all AI nodes. If only some AI nodes complete, only those are charged. Failed provider calls are never charged.

---

## Plans and limits

| | Free | Pro ($19/mo) | Business ($49/mo) |
| --- | --- | --- | --- |
| Credits / month | 1,000 | 10,000 | Unlimited |
| Active workflows | 3 | 20 | Unlimited |
| Chatbots | 1 | 5 | Unlimited |
| Marketing emails / month | 300 | 10,000 | Unlimited |
| AI agents | 1 | 10 | Unlimited |
| Seats | 2 | 10 | Unlimited |

Limits are enforced server-side:

- `403 workflow_limit` when activating too many workflows
- `403 chatbot_limit` / `403 agent_limit`
- `403 email_limit` when the monthly recipient allowance would be exceeded
- `403 seat_limit` on invites

---

## Tools Hub

`/dashboard/tools` lists every built-in tool. All of them run inside this app; nothing separate has to be installed.

### SEO audit and email outreach

| Tool | What it really does | Cost |
| --- | --- | --- |
| **SEO Audit** | Fetches the live page server-side (SSRF-guarded: private IPs and internal hosts are blocked), parses the HTML and returns a weighted 0–100 score. Checks title, meta description, H1/H2, image alt coverage, canonical, viewport, language, Open Graph, JSON-LD, word count, internal links, noindex, HTTPS and response time. | 3 credits per successful audit |
| **Email Outreach** | Sends from **your own** Gmail SMTP (app password) or **Brevo** account. Supports spintax (`{Hi|Hello}`) and `{{name}}`, `{{company}}`, `{{city}}` merge tags, live preview, per-recipient results and a delivery log. | 0 credits; monthly plan email cap applies |

**Gmail setup (2 minutes)**

1. Turn on 2-Step Verification in your Google Account.
2. Open [Google App passwords](https://myaccount.google.com/apppasswords) and create one for “AI Automation”.
3. In **Tools Hub → Email Outreach**, choose **Gmail SMTP**, enter your address and paste the 16-character app password. Save, then **Send test email**.

Gmail allows roughly **500 recipients/day**; the app cannot raise that provider limit. Brevo uses your plan's quota and a verified sender.

**Where credentials live**

- One sender per workspace, stored in the `email_accounts` table.
- SMTP passwords and Brevo API keys are encrypted with AES-256-GCM using `TOOLS_ENCRYPTION_KEY` before insert, and are **never** returned to the browser.
- The monthly email limit is checked before any message is sent; up to 25 recipients per batch.

### Tools Hub API

| Method + route | Purpose |
| --- | --- |
| `POST /api/tools/seo/audit` | Real audit; credit preflight + charge on success only |
| `GET/POST /api/tools/email/account` | Read summary / save encrypted sender credentials |
| `POST /api/tools/email/test` | Send a test message through the saved sender |
| `POST /api/tools/email/send` | Render merge tags and deliver outreach with plan-limit enforcement |

Tables: `tool_runs` (audit/send history), `email_accounts` (encrypted sender), `email_outreach_sends` (per-recipient delivery log).

---

## Stripe billing

1. Create two recurring Prices in Stripe and set `STRIPE_PRICE_PRO` / `STRIPE_PRICE_BUSINESS`.
2. Set `STRIPE_SECRET_KEY` and `NEXT_PUBLIC_APP_URL`.
3. Add a webhook endpoint pointing at `https://your-domain.com/api/billing/webhook`.
4. Subscribe it to:
   - `checkout.session.completed`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
5. Put the signing secret in `STRIPE_WEBHOOK_SECRET`.

`POST /api/billing/checkout` creates a subscription Checkout session with workspace metadata. The webhook verifies `stripe-signature` (HMAC-SHA256, 5-minute tolerance) and upserts `subscriptions`. With no Stripe keys the endpoint returns an honest `501`; in demo mode the billing page shows a simulated checkout dialog.

---

## Scheduled workers

Both need `CRON_SECRET` and a connected database. Run them every 1–5 minutes.

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://your-domain.com/api/cron/campaigns
curl -H "Authorization: Bearer $CRON_SECRET" https://your-domain.com/api/cron/workflows
```

On Windows with XAMPP, Task Scheduler can run the same calls with `curl.exe`.

- **Campaigns:** sends due campaigns, continues large audiences in batches of 50 and sends sequence follow-ups. Without Brevo nothing is sent. Every email carries an unsubscribe link when `NEXT_PUBLIC_APP_URL` is set.
- **Workflows:** runs Active workflows whose Schedule trigger came due (5-field cron, in the node's timezone). A minute missed by more than 15 minutes is skipped.

---

## Workflow triggers

In the builder, select a **Webhook**, **Form submit** or **Email received** trigger, choose *Generate trigger URL*, save and set the workflow to **Active**.

```bash
curl -X POST "https://your-domain.com/api/hooks/<workflow-id>?token=<secret>" \
  -H "Content-Type: application/json" -d '{"email":"lead@example.com","name":"Sam"}'
```

Sent fields are available as `{{trigger.body.name}}` or `{{email}}`; a payload with `email` also fills `{{contact.email}}`, so *Create CRM contact* and *Send email* work directly. Payloads are limited to 64 KB and 60 calls a minute. *New secret* revokes the old URL.

---

## Website chat widget

Open a chatbot, set it **Active** with the Website channel on, and paste its snippet before `</body>` of any page:

```html
<script src="https://your-domain.com/embed.js" data-bot="EMBED_KEY" async></script>
```

Each reply costs 1 credit of the bot's workspace and needs an AI key. Visitors are rate limited.

---

## Contact form

`/contact` saves each message as a CRM contact in the workspace owned by `SITE_OWNER_EMAIL` (and emails it when Brevo is configured). In local development the only workspace is used if the variable is unset. Otherwise the page offers a plain email link instead.

---

## API routes

| Method + route | Purpose |
| --- | --- |
| `GET/POST /api/workflows` | List / create workflows |
| `PATCH/DELETE /api/workflows/:id` | Update / delete |
| `POST /api/workflows/:id/run` | Preflight, execute, charge, persist run |
| `GET/POST /api/chatbots` | List / create chatbots |
| `PATCH/DELETE /api/chatbots/:id` | Update / delete |
| `POST /api/chatbots/:id/chat` | 1-credit reply + conversation persistence |
| `GET/POST/DELETE /api/chatbots/:id/documents` | Knowledge-base ingest (3 credits) / list / delete |
| `GET/POST /api/campaigns` | List / create campaigns |
| `PATCH/DELETE /api/campaigns/:id` | Update / delete |
| `POST /api/campaigns/:id/send` | Monthly allowance check + Brevo delivery |
| `GET/POST /api/contacts` | List / create contacts |
| `POST /api/contact` | Public website contact form |
| `GET/POST /api/public/chat/:key` | Website chat widget |
| `/api/chat/*` | AI chat threads |
| `/api/forms/*`, `/api/public/form/:slug` | Form builder and public submissions |
| `/api/tables/*` | Tables, columns and rows |
| `/api/sites/*`, `/api/public/analytics` | Websites and the page view beacon (`/a.js`) |
| `/api/sign/*`, `/api/public/sign/:token` | Signature requests and the signing page |
| `GET/PATCH /api/notifications` | Email notification preferences |
| `* /api/hooks/:id` | Workflow trigger URL (secret required) |
| `GET /api/cron/workflows` | Scheduled workflow worker |
| `GET/POST /api/public/unsubscribe/:id` | Campaign unsubscribe |
| `POST /api/auth/password` | Change or set password |
| `POST /api/billing/portal` | Stripe billing portal (change or cancel plan) |
| `GET/POST /api/workspaces`, `POST /api/workspaces/switch` | List, create (up to 3 owned) and switch workspaces |
| `PATCH/DELETE /api/contacts/:id` | Update / delete |
| `POST /api/contacts/:id/score` | AI lead score (2 credits) |
| `GET/POST /api/agents` | List / create agents |
| `PATCH/DELETE /api/agents/:id` | Update / delete |
| `POST /api/agents/:id/run` | Agent task (10 credits) |
| `GET/POST /api/members` | List / invite (returns `devLink` when email is unconfigured) |
| `PATCH/DELETE /api/members/:id` | Change role / remove |
| `PATCH/DELETE /api/workspace` | Rename, or delete the workspace (owner, typed name) |
| `PATCH /api/profile` | Change display name |
| `POST /api/billing/checkout` | Stripe Checkout session |
| `POST /api/billing/webhook` | Stripe events (admin DB client) |
| `GET /api/cron/campaigns` | Scheduled campaign worker |
| `GET /api/credits` | Current balance |
| `/api/bookings/*`, `/api/public/book/:slug` | Booking pages and public booking |
| `/api/inbox/*` | Live chat inbox |
| `/api/projects`, `/api/tasks` | Projects and tasks |
| `/api/docs/*` | Documents, sharing and writing help |
| `/api/recordings/*`, `/api/public/recordings/:token` | Screen recordings and share links |
| `/api/studio/*` | Image generation and file transcription |
| `/api/tools/keywords`, `/api/tools/pagespeed` | Keyword ideas and page speed |
| `GET/POST/DELETE /api/chatbots/:id/telegram` | Connect a Telegram bot |
| `POST /api/public/telegram/:id` | Telegram webhook (secret header) |
| `POST /api/credits/consume` | Guarded manual charge |
| `POST /api/tools/seo/audit` | Real on-page SEO audit (3 credits on success) |
| `GET/POST /api/tools/email/account` | Read / save encrypted Gmail SMTP or Brevo sender |
| `POST /api/tools/email/test` | Send a test email through the saved sender |
| `POST /api/tools/email/send` | Send outreach with merge tags + plan limit |

Demo-local entities are sent as snapshots to chat, score, agent-run and campaign-send endpoints so validation and credit logic stay server-side.

---

## Project structure

```text
ai-automation-ai/
├─ app/
│  ├─ (auth)/login, signup        # Auth pages
│  ├─ auth/callback, confirm      # Magic-link + legacy callbacks
│  ├─ api/auth/google/...         # Google OAuth start + callback
│  ├─ dashboard/...               # Product screens
│  ├─ api/...                     # Route handlers
│  ├─ layout.tsx, page.tsx        # Root layout + landing page
│  └─ globals.css
├─ components/
│  ├─ ui/                         # shadcn/ui-style primitives
│  ├─ dashboard/                  # Shell, sidebar, header, charts
│  ├─ workflow/                   # React Flow builder
│  ├─ tools/                      # Tools Hub panels + tool cards
│  ├─ chatbots/, email/, crm/, agents/, ...
│  └─ shared/                     # Upgrade dialog, empty states, etc.
├─ lib/
│  ├─ db/                         # mysql2 pool, query adapter, credits, config
│  ├─ auth/                       # password, session, users, magic links, mail, google
│  ├─ data.ts                     # Server data loaders (demo + MySQL)
│  ├─ workspace.ts                # Session → workspace/plan/credits
│  ├─ credits.ts                  # Preflight + ledger writes
│  ├─ plans.ts                    # Plans, limits, credit costs
│  ├─ run-workflow.ts             # Node executor
│  ├─ ai.ts, ingest.ts            # OpenAI + document ingestion
│  ├─ campaign-sender.ts          # Brevo delivery
│  ├─ seo.ts, mailer.ts, tools.ts # Tools Hub: audit, SMTP/Brevo, run log
│  ├─ templating.ts               # Spintax + merge tags (shared with UI)
│  ├─ crypto.ts, tools-catalog.ts # Credential encryption + tool list
│  └─ demo-data.ts, demo-store.ts # Seeded demo mode + localStorage
├─ scripts/
│  ├─ sql/schema.sql              # Full MySQL schema
│  ├─ setup-db.ts                 # npm run db:setup
│  ├─ seed.ts                     # npm run db:seed
│  └─ env.ts                      # .env loader for scripts
├─ middleware.ts                  # Cookie-based dashboard guard
├─ tailwind.config.ts
├─ next.config.mjs
├─ .env.example
└─ README.md
```

---

## Testing checklist

Run `npm run typecheck` and `npm run build` first, then `npm start` and verify:

**Marketing + auth**
- [ ] Landing page renders, pricing anchors scroll, mobile nav works.
- [ ] `/login` and `/signup` render; password, magic link and Google paths are offered.
- [ ] Signed-out `/dashboard` redirects to `/login?next=…`; after sign-in you land there.
- [ ] A magic link works once and is rejected on reuse.
- [ ] A new signup gets a Free workspace with 1,000 credits.

**Dashboard**
- [ ] Sidebar collapse, workspace switcher, credit meter and user menu work.
- [ ] Overview KPIs, charts and activity render without console errors.

**Workflows**
- [ ] Create from blank + template; drag/connect/configure nodes; save.
- [ ] Run a 2-AI-node workflow with `OPENAI_API_KEY`: charges 10 credits and logs each node.
- [ ] Without `OPENAI_API_KEY`: AI nodes report `not configured`, nothing is charged.
- [ ] Exhaust credits (or set a tiny balance) and confirm **402 + Upgrade dialog**.
- [ ] Duplicate, pause, filter, delete; role restrictions for members.

**Chatbots**
- [ ] Create a bot; edit prompt/personality/temperature and chat immediately.
- [ ] Each message costs 1 credit; sidebar meter decreases.
- [ ] Upload a `.txt`/PDF, see the 3-credit charge, and chat using that context.
- [ ] 402 dialog when out of credits; embed snippet copies.

**Email**
- [ ] Create a broadcast and a sequence; HTML preview updates.
- [ ] Send/schedule; monthly allowance meter updates.
- [ ] Without Brevo: immediate send reports an honest failure and sends nothing.
- [ ] Create/edit/delete lists and templates; audience counts are honest.

**CRM**
- [ ] Create/edit/delete contacts; tags, stages and follow-up dates persist.
- [ ] Table ↔ pipeline views agree; stage moves persist after refresh.
- [ ] AI lead score costs 2 credits when OpenAI is configured; 503 otherwise with no charge.

**Agents**
- [ ] Create from preset or scratch; pause/resume/delete.
- [ ] Run a task: 10 credits, step trace, output and history persist.
- [ ] 402 works and no task is recorded when blocked.

**Integrations / analytics / billing / settings**
- [ ] Integrations shows which services are set up on the server.
- [ ] Analytics ranges switch, donut/bar/line charts render, CSV downloads.
- [ ] Billing: with no Stripe keys, checkout returns `501` and the UI explains what to add.
- [ ] Settings: rename workspace/slug, update profile, invite/change role/remove member, notification switches, JSON export.
- [ ] Member invite without Brevo surfaces a one-time `devLink`.

**Database spot checks**
- [ ] `npm run db:setup` then `npm run db:seed` is repeatable and leaves Acme Growth Labs intact.
- [ ] `credits_ledger` rows are negative for charges and monthly usage matches the sidebar.
- [ ] A second workspace cannot read the first workspace's rows (every query is scoped by `workspace_id`).

---

## Deployment notes

- Deploy to any **Node host** (VPS, Railway, Render, Fly.io) or Vercel. The app needs a persistent Node runtime and an outbound MySQL connection.
- **XAMPP shared hosting (hPanel/cPanel) generally cannot run a Next.js Node server.** Use it for MySQL only if a remote connection is offered; otherwise host the database alongside the app on a VPS.
- Set all environment variables in the host dashboard, including `MYSQL_*` (or `DATABASE_URL`) and `NEXT_PUBLIC_APP_URL`.
- Run `npm run db:setup` against the production database before the first signup. Use a dedicated MySQL user with rights limited to the `ai-automation` schema.
- Set `NEXT_PUBLIC_APP_URL` to the production HTTPS origin, then register:
  - Google OAuth redirect: `${NEXT_PUBLIC_APP_URL}/api/auth/google/callback`
  - Stripe webhook: `${NEXT_PUBLIC_APP_URL}/api/billing/webhook`
- Add cron jobs for `/api/cron/campaigns` and `/api/cron/workflows`, and set `SITE_OWNER_EMAIL` for the contact form.
- Enable the Stripe customer portal (with plan switching) in the Stripe dashboard.
- `pdf-parse` is marked as a server external package in `next.config.mjs`; do not import it from client components.
- Consider TLS for MySQL and rate limiting at the edge for auth and AI endpoints before heavy public traffic.

---

## Honest limitations

AI Automation is production-shaped, not a finished multi-year product. The following are intentionally explicit:

- **WhatsApp** is not available: Meta requires a verified business account. Google and Slack connect through an Apps Script web app and an incoming webhook, not OAuth.
- **Chatbot RAG** ranks document passages by keyword relevance (BM25), not embeddings. The `document_chunks` table is ready for vector search.
- **Workflows** run every step in the palette. Delays over 20 seconds need the cron worker; loops are capped at 100 items.
- **AI agents** can search, read bookings and email contacts already in the CRM (3 emails per task at most).
- **Studio** features depend on the browser: screen recording needs a desktop browser, live dictation needs Chrome or Edge, voice-overs are English only and download a model of about 90 MB once. Image generation uses a free service that can be slow.
- **Recordings** are stored in the database: 60 MB each, 200 MB per workspace, 1 GB in total.
- **SEO** covers on-page audit, keyword ideas and page speed. Rank tracking and backlinks need paid data.
- **Demo mode** AI output is deterministic/simulated and says so. Demo entities live in `localStorage` and are not shared between browsers.
- **Billing** handles checkout and subscription status sync. Proration, invoices API and tax handling are delegated to Stripe.
- **Analytics** is derived from the ledger and stored counters; it is not a separate warehouse.
- **E-Sign** is a simple electronic signature (name, drawing, time, address, document hash). It is not a certified digital signature.
- **Website analytics** counts page views and custom events; raw views are kept for 180 days (removed by the workflow cron).
- No automated test suite is included; the checklist above is the QA contract. Add Playwright/Vitest before a public launch.

---

Built for teams that want automation they can see, meter and trust.
