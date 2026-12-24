#!/usr/bin/env bash
#
# Runs scheduled email campaigns and workflows. Add one cron job in hPanel
# (Advanced → Cron Jobs), every 5 minutes:
#
#   bash $HOME/domains/<domain>/app/current/cron.sh
#
# The secret is read from app/.env, so it never appears in hPanel.
set -uo pipefail

APP="$(cd "$(dirname "$0")/.." && pwd)"
SECRET="$(sed -n 's/^[[:space:]]*CRON_SECRET=//p' "$APP/.env" | tail -n 1 | tr -d "\"'\r" | sed -E 's/[[:space:]]+$//')"
URL="$(cat "$APP/.app-url")"
[ -n "$SECRET" ] || { echo "CRON_SECRET is empty in $APP/.env" >&2; exit 1; }

for job in campaigns workflows; do
  printf 'Authorization: Bearer %s\n' "$SECRET" |
    curl -sS --max-time 280 -H @- "$URL/api/cron/$job"
  echo
done
