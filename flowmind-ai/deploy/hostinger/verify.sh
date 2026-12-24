#!/usr/bin/env bash
#
# Asks Hostinger for the site the way visitors will, after a release went live.
# Runs on the GitHub runner.
#
#   verify.sh <domain> <release id> <server>
#
# It connects to the server itself and names the domain on its own, so it also
# works before the DNS record points to Hostinger. The certificate is not
# checked for the same reason.
set -uo pipefail

DOMAIN="$1"
RELEASE="$2"
SERVER="$3"

ipv4() {
  getent ahostsv4 "$1" | awk '{ print $1 }' | sort -u
}

ask() {
  curl -sk --max-time 25 --resolve "$DOMAIN:443:$1" "https://$DOMAIN$2" || true
}

addresses="$(ipv4 "$SERVER"; ipv4 "$DOMAIN")"
for attempt in $(seq 1 18); do
  for address in $addresses; do
    if [ "$(ask "$address" "/deploy-id.txt?check=$attempt")" = "$RELEASE" ]; then
      echo "Release $RELEASE answers on $DOMAIN."
      if [ "$(curl -sk --max-time 25 --resolve "$DOMAIN:443:$address" -o /dev/null -w '%{http_code}' "https://$DOMAIN/login")" != "200" ]; then
        echo "::error::/login does not answer 200."
        exit 1
      fi
      echo "Login page: 200"
      exit 0
    fi
  done
  echo "Attempt $attempt: not answering yet"
  sleep 5
done
echo "::error::Release $RELEASE does not answer on $DOMAIN. Hostinger did not start the app, or still runs the old one."
exit 1
