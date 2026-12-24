# Deploying to Hostinger (hPanel)

## What gets deployed

| Part | Where it can run | In this workflow |
|---|---|---|
| `flowmind-ai/` (Next.js + MySQL) | Hostinger web or cloud plan with Node.js and SSH | Yes |
| Flask site (`backend/`, `js/`, `css/`, `admin/`) | Needs a VPS; Hostinger web plans do not run Python | No |

Every push to `main` that touches `flowmind-ai/` builds the app and rehearses
the server steps against a temporary database. It is uploaded to Hostinger only
once the variable `HOSTINGER_DOMAIN` is set.

## One-time setup

### 1. hPanel

1. **Domain or subdomain**: add an empty one (for example `app.yourdomain.com`)
   and turn on SSL. A folder that already holds a website is refused. The
   workflow expects `domains/<name>/public_html`; if hPanel created a subdomain
   inside another domain's `public_html`, add it as a website instead.
2. **Databases → MySQL**: create a database and a user with all privileges.
3. **Advanced → SSH Access**: enable SSH and add a public key. Note the host,
   port (usually 65002) and username.

### 2. GitHub (Settings → Secrets and variables → Actions)

Secrets: `HOSTINGER_HOST`, `HOSTINGER_PORT`, `HOSTINGER_USER`,
`HOSTINGER_SSH_KEY` (the private key, including the BEGIN and END lines).

Variable: `HOSTINGER_DOMAIN` (for example `app.yourdomain.com`). Optional:
`APP_URL` if the public address differs from `https://<domain>`.

### 3. First deploy

Run the workflow (Actions → Deploy to Hostinger → Run workflow). The first run
creates `domains/<domain>/app/.env` on the server and stops, listing what is
missing. Fill it in over SSH:

```bash
nano ~/domains/<domain>/app/.env
```

`MYSQL_*` come from step 1. `TOOLS_ENCRYPTION_KEY` is any long random text;
never change it later. Then run the workflow again. Tables are created
automatically; no demo accounts are added.

Never set `ALLOW_DEV_LINKS` on a public server: it shows sign-in links to
whoever asks.

### 4. Scheduled jobs

hPanel → Advanced → Cron Jobs, every 5 minutes (needs `CRON_SECRET`):

```bash
bash $HOME/domains/<domain>/app/current/cron.sh
```

## If a deploy fails

The job puts the previous release and `.htaccess` back and prints the app's
last errors in its log. The last three releases are kept on the server.
