#!/usr/bin/env bash
#
# Puts an uploaded release live on Hostinger, and takes it back. Runs on the
# server; the workflow pipes it over SSH:
#
#   ssh hostinger 'bash -s -- activate <domain> <release id>' < server.sh
#
# Commands:
#   activate <domain> <id>   set up tables, test the release, make it live
#   rollback <domain>        undo the last activate
#   finish   <domain>        accept the last activate, delete old releases
#   report   <domain>        print what is needed to find out why it failed
#
# Layout. The app sits next to public_html, not in it, so none of its files can
# be opened from the web:
#
#   domains/<domain>/
#     app/releases/<id>/     one folder per deploy
#     app/current            link to the live release
#     app/.env               secrets, written by hand, never by a deploy
#     public_html/.htaccess  one managed block: everything goes to /nodeapp/
#     public_html/nodeapp/   holds only the .htaccess that starts the app
set -euo pipefail

BEGIN_MARK="# BEGIN ai-automation app"
END_MARK="# END ai-automation app"
REQUIRED_KEYS="MYSQL_DATABASE MYSQL_USER MYSQL_PASSWORD TOOLS_ENCRYPTION_KEY"

fail() {
  echo "ERROR: $*" >&2
  exit 1
}

COMMAND="${1:-}"
DOMAIN="${2:-}"
[[ "$DOMAIN" =~ ^[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z0-9-]+$ ]] || fail "give the domain, for example app.example.com"

SITE="$HOME/domains/$DOMAIN"
WEB="$SITE/public_html"
APP="$SITE/app"
NOTES="$APP/.last-activate"

# CloudLinux installs Node.js under /opt/alt. NODE_BIN overrides it in tests.
find_node() {
  if [ -n "${NODE_BIN:-}" ]; then
    echo "$NODE_BIN"
    return
  fi
  local version bin
  for version in 22 20; do
    for bin in "/opt/alt/alt-nodejs$version/root/usr/bin/node" "/opt/alt/alt-nodejs$version/root/bin/node"; do
      if [ -x "$bin" ]; then
        echo "$bin"
        return
      fi
    done
  done
  return 1
}

env_value() {
  sed -n "s/^[[:space:]]*$1=//p" "$APP/.env" | tail -n 1 | tr -d "\"'\r" | sed -E 's/(^|[[:space:]]+)#.*$//; s/[[:space:]]+$//'
}

# Never takes over a folder that already holds another website.
check_web_folder() {
  [ -d "$WEB" ] || fail "$WEB does not exist. Add the domain $DOMAIN in hPanel first."
  grep -qxF "$BEGIN_MARK" "$WEB/.htaccess" 2>/dev/null && return
  local entry name
  for entry in "$WEB"/*; do
    [ -e "$entry" ] || continue
    name="$(basename "$entry")"
    case "$name" in
      default.php | cgi-bin | nodeapp) ;;
      *) fail "public_html of $DOMAIN already has a website ($name). Use an empty domain or subdomain, or move those files away yourself." ;;
    esac
  done
}

check_settings() {
  local key missing=""
  if [ ! -f "$APP/.env" ]; then
    mkdir -p "$APP"
    (
      umask 077
      cat > "$APP/.env" <<'TEMPLATE'
# Fill these in, then run the deploy again. This file stays on the server.
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_DATABASE=
MYSQL_USER=
MYSQL_PASSWORD=
# A long random text. Never change it later, saved keys would become unreadable.
TOOLS_ENCRYPTION_KEY=
CRON_SECRET=
SITE_OWNER_EMAIL=
OPENAI_API_KEY=
BREVO_API_KEY=
BREVO_SENDER_EMAIL=
STRIPE_SECRET_KEY=
STRIPE_PRICE_PRO=
STRIPE_PRICE_BUSINESS=
STRIPE_WEBHOOK_SECRET=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
TEMPLATE
    )
  fi
  for key in $REQUIRED_KEYS; do
    [ -n "$(env_value "$key")" ] || missing="$missing $key"
  done
  [ -z "$missing" ] || fail "fill in these in $APP/.env and run the deploy again:$missing"
}

root_block() {
  cat <<HTACCESS
$BEGIN_MARK
# Written by deploy/hostinger/server.sh. The next deploy replaces this block.
<IfModule mod_rewrite.c>
  RewriteEngine On
  # A check for the SSL certificate must stay reachable over plain HTTP.
  RewriteRule ^\.well-known/acme-challenge/ - [L]
  RewriteCond %{HTTPS} !=on
  RewriteCond %{HTTP:X-Forwarded-Proto} !=https
  RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [R=301,L]
  # Already rewritten to /nodeapp/, never add the prefix a second time.
  RewriteRule ^nodeapp(/|\$) - [L]
  RewriteRule ^(.*)\$ /nodeapp/\$1 [L]
</IfModule>
$END_MARK
HTACCESS
}

app_block() {
  cat <<HTACCESS
# Written by deploy/hostinger/server.sh. The next deploy replaces this file.
PassengerAppRoot "$APP/current"
PassengerBaseURI "/nodeapp"
PassengerNodejs "$1"
PassengerAppType node
PassengerStartupFile app.js
HTACCESS
}

# Puts the managed block first and keeps everything else. Prints the backup's
# path when the file changed, "none" when there was no file before.
install_root_block() {
  local file="$WEB/.htaccess" new backup
  if [ -f "$file" ] && [ "$(grep -cxF "$BEGIN_MARK" "$file")" != "$(grep -cxF "$END_MARK" "$file")" ]; then
    fail "public_html/.htaccess has only one of the BEGIN/END lines. Repair it by hand first."
  fi
  new="$(mktemp "$WEB/.htaccess.XXXXXX")"
  root_block > "$new"
  if [ -f "$file" ]; then
    echo >> "$new"
    sed "/^$BEGIN_MARK\$/,/^$END_MARK\$/d" "$file" | sed '/[^[:space:]]/,$!d' >> "$new"
  fi
  if [ -f "$file" ] && cmp -s "$new" "$file"; then
    rm -f "$new"
    return
  fi
  backup="none"
  if [ -f "$file" ]; then
    mkdir -p "$APP/backups"
    backup="$APP/backups/htaccess.$(date -u +%Y%m%d-%H%M%S)"
    cp -p "$file" "$backup"
  fi
  chmod 644 "$new"
  mv -f "$new" "$file"
  echo "$backup"
}

live_release() {
  if [ -L "$APP/current" ]; then basename "$(readlink "$APP/current")"; fi
}

# LiteSpeed keeps the old app running until restart.txt changes. Stopping what
# is left of older releases also frees the plan's process limit.
go_live() {
  local release="$APP/releases/$1"
  ln -sfn "releases/$1" "$APP/current.new"
  mv -Tf "$APP/current.new" "$APP/current"
  mkdir -p "$release/tmp"
  touch "$release/tmp/restart.txt"
  stop_apps_except "$1"
}

stop_apps_except() {
  local process folder releases
  releases="$(cd "$APP/releases" && pwd -P)"
  for process in /proc/[0-9]*; do
    folder="$(readlink "$process/cwd" 2>/dev/null || true)"
    case "$folder" in
      "$releases/$1" | "$releases/$1"/*) ;;
      "$releases"/*) kill "${process#/proc/}" 2>/dev/null || true ;;
    esac
  done
}

activate() {
  local id="${1:-}" node backup
  [[ "$id" =~ ^[A-Za-z0-9-]+$ ]] || fail "release id is missing"
  local release="$APP/releases/$id"
  rm -f "$NOTES" # left behind by a deploy that was cut off
  [ -f "$release/app.js" ] || fail "release $id is not on the server"
  check_web_folder
  check_settings
  node="$(find_node)" || fail "no Node.js 20 or 22 under /opt/alt. Ask Hostinger support to enable Node.js for this plan."
  echo "Node.js: $node ($("$node" --version))"
  echo "https://$DOMAIN" > "$APP/.app-url"

  # Nothing live has changed yet. A release that cannot run stops here.
  if ! "$node" "$release/apply-schema.js" "$APP/.env" < /dev/null ||
    ! "$node" "$release/boot-check.js" "$release" "$id" "$DOMAIN" < /dev/null; then
    rm -rf "$release"
    fail "release $id does not run on this server"
  fi

  echo "previous=$(live_release)" > "$NOTES"
  mkdir -p "$WEB/nodeapp"
  app_block "$node" > "$WEB/nodeapp/.htaccess.new"
  mv -f "$WEB/nodeapp/.htaccess.new" "$WEB/nodeapp/.htaccess"
  go_live "$id"
  backup="$(install_root_block)"
  echo "htaccess=$backup" >> "$NOTES"
  echo "Release $id is live."
}

rollback() {
  local live previous backup
  if [ ! -f "$NOTES" ]; then
    echo "Nothing to undo: the live site was not changed."
    return
  fi
  live="$(live_release)"
  previous="$(sed -n 's/^previous=//p' "$NOTES")"
  backup="$(sed -n 's/^htaccess=//p' "$NOTES")"

  case "$backup" in
    "") ;;
    none) rm -f "$WEB/.htaccess" ;;
    *)
      cp -p "$backup" "$WEB/.htaccess.old"
      mv -f "$WEB/.htaccess.old" "$WEB/.htaccess"
      ;;
  esac

  if [ -n "$previous" ] && [ -d "$APP/releases/$previous" ]; then
    go_live "$previous"
    echo "Back on release $previous."
  else
    rm -f "$APP/current" "$WEB/nodeapp/.htaccess"
    rmdir "$WEB/nodeapp" 2>/dev/null || true
    stop_apps_except none
    echo "Removed the app from public_html again. It was not there before this deploy."
  fi
  if [ -n "$live" ] && [ "$live" != "$previous" ]; then rm -rf "$APP/releases/$live"; fi
  rm -f "$NOTES"
}

# Keeps the live release and the two before it. Their names start with the date.
finish() {
  local live release extra
  local releases=("$APP"/releases/*/)
  live="$(live_release)"
  extra=$((${#releases[@]} - 3))
  for release in "${releases[@]}"; do
    [ "$extra" -gt 0 ] || break
    [ "$(basename "$release")" != "$live" ] || continue
    rm -rf "$release"
    extra=$((extra - 1))
  done
  rm -f "$NOTES"
}

report() {
  echo "== files in public_html"
  find "$WEB" -mindepth 1 -maxdepth 1 -printf '%y %f\n' | sort -k2
  echo "== public_html/nodeapp/.htaccess"
  cat "$WEB/nodeapp/.htaccess" 2>/dev/null || true
  echo "== live release: $(live_release)"
  echo "== last errors of the app"
  tail -n 40 "$APP/current/stderr.log" 2>/dev/null || true
}

# Called last, so bash has read the whole script before anything runs.
case "$COMMAND" in
  rollback | finish | report) "$COMMAND" ;;
  activate) activate "${3:-}" ;;
  *) fail "usage: server.sh activate|rollback|finish|report <domain> [release id]" ;;
esac
