#!/bin/bash
# Edge test (audit A-008): the staging stack from infra/compose behind Caddy, then
# checks who sets which header. Needs docker + compose and sudo for /etc/goyce.
#   infra/caddy/test/edge-check.sh <api-image>
# Run by .github/workflows/deploy-edge-checks.yml; never on the server.
# ok() never fails, so "test && ok || bad" is a safe if-then-else here.
# shellcheck disable=SC2015
set -euo pipefail
API_IMAGE=${1:?api image}
ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
CADDY_IMAGE=$(sed -n 's/^ *image: \(caddy:.*\)$/\1/p' "$ROOT/infra/compose/edge.yml")
PASS=$(openssl rand -hex 12)
fail=0
ok()  { printf '  ok   %s\n' "$1"; }
bad() { printf '  FAIL %s\n' "$1"; fail=1; }

echo "== setup (test secrets, never real ones)"
sudo install -d -m 755 /etc/goyce/staging
printf 'POSTGRES_PASSWORD=%s\nDB_MIGRATOR_PASSWORD=%s\nDB_APP_PASSWORD=%s\n' \
  "$(openssl rand -hex 16)" "$(openssl rand -hex 16)" "$(openssl rand -hex 16)" | sudo tee /etc/goyce/staging/db.env >/dev/null
printf 'AUTH_KEY=%s\nMEDIA_HMAC_SECRET=%s\nS3_ENDPOINT=\nMEDIA_PUBLIC_BASE=https://cdn-staging.goycheashig.az\nMEDIA_SIGNED_BASE=https://media-staging.goycheashig.az\n' \
  "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" | sudo tee /etc/goyce/staging/app.env >/dev/null
HASH=$(printf '%s\n%s\n' "$PASS" "$PASS" | docker run --rm -i --network none "$CADDY_IMAGE" caddy hash-password | tail -1 | tr -d '\r')
printf 'PROD_HOST=goycheashig.az\nSTAGING_HOST=staging.goycheashig.az\nSTAGING_USER=goyce\nSTAGING_PASS_HASH=%s\n' \
  "$(printf '%s' "$HASH" | base64 -w0)" | sudo tee /etc/goyce/edge.env >/dev/null
sudo chmod 644 /etc/goyce/staging/*.env /etc/goyce/edge.env
for n in goyce-edge-prod goyce-edge-staging; do docker network inspect "$n" >/dev/null 2>&1 || docker network create "$n" >/dev/null; done
IMAGES=$(mktemp); printf 'API_IMAGE=%s\nWORKER_IMAGE=%s\n' "$API_IMAGE" "$API_IMAGE" > "$IMAGES"
dc() { docker compose -p goyce-staging -f "$ROOT/infra/compose/compose.yml" --env-file "$ROOT/infra/compose/env/staging.env" \
         --env-file /etc/goyce/staging/db.env --env-file "$IMAGES" "$@"; }
dc up -d --wait postgres
dc run --rm migrate
dc up -d --wait api
docker compose -p goyce-edge -f "$ROOT/infra/compose/edge.yml" up -d --wait

hdr() { # hdr <name> <headers-file>: value(s) of a header, one per line
  grep -i "^$1:" "$2" | sed 's/^[^:]*: *//; s/\r$//'
}
common() { # common <headers-file> <label>
  local f=$1 l=$2
  [[ "$(hdr strict-transport-security "$f")" == "max-age=31536000; includeSubDomains" ]] && ok "$l: HSTS" || bad "$l: HSTS"
  [[ "$(hdr x-content-type-options "$f" | sort -u)" == nosniff ]] && ok "$l: nosniff" || bad "$l: nosniff"
  [[ "$(hdr referrer-policy "$f")" == strict-origin-when-cross-origin ]] && ok "$l: Referrer-Policy" || bad "$l: Referrer-Policy"
  [[ -n "$(hdr permissions-policy "$f")" ]] && ok "$l: Permissions-Policy" || bad "$l: Permissions-Policy"
  [[ "$(hdr content-security-policy "$f" | wc -l)" == 1 ]] && ok "$l: exactly one CSP" || bad "$l: exactly one CSP"
  [[ -z "$(hdr server "$f")" ]] && ok "$l: no Server header" || bad "$l: no Server header"
}
FALLBACK="default-src 'none'; frame-ancestors 'none'"
H=$(mktemp)

echo "== site page through Caddy: CSP of the application"
code=$(curl -s -o /dev/null -D "$H" -w '%{http_code}' -H 'Host: staging.goycheashig.az' http://127.0.0.1:8080/)
[[ $code == 200 ]] && ok "page 200" || bad "page $code"
csp=$(hdr content-security-policy "$H")
[[ $csp == *youtube-nocookie.com* && $csp != *ytimg* ]] && ok "page: app CSP (youtube-nocookie.com, no ytimg)" || bad "page: app CSP — got: $csp"
[[ $csp != "$FALLBACK" ]] && ok "page: not the fallback" || bad "page: fallback CSP"
[[ "$(hdr x-robots-tag "$H")" == "noindex, nofollow" ]] && ok "staging: noindex" || bad "staging: noindex"
common "$H" page

echo "== /api through Caddy: API CSP of the application"
curl -s -o /dev/null -D "$H" -H 'Host: staging.goycheashig.az' http://127.0.0.1:8080/api/v1/health
csp=$(hdr content-security-policy "$H")
[[ $csp == "default-src 'none'"* && $csp != "$FALLBACK" ]] && ok "api: app API CSP" || bad "api: CSP — got: $csp"
common "$H" api

echo "== Caddy's own 404 (unknown host): fallback CSP"
code=$(curl -s -o /dev/null -D "$H" -w '%{http_code}' -H 'Host: unknown.example' http://127.0.0.1:8080/)
[[ $code == 404 ]] && ok "unknown host 404" || bad "unknown host $code"
[[ "$(hdr content-security-policy "$H")" == "$FALLBACK" ]] && ok "404: fallback CSP" || bad "404: CSP — got: $(hdr content-security-policy "$H")"
common "$H" caddy-404

echo "== staging is open: no password prompt"
code=$(curl -s -o /dev/null -D "$H" -w '%{http_code}' -H 'Host: staging.goycheashig.az' http://127.0.0.1:8080/)
[[ $code == 200 ]] && ok "staging 200 without password" || bad "staging without password: $code"
[[ -z "$(hdr www-authenticate "$H")" ]] && ok "no WWW-Authenticate" || bad "WWW-Authenticate present"

echo "== Caddy's own 502 (prod api not running here): fallback CSP"
code=$(curl -s -o /dev/null -D "$H" -w '%{http_code}' -H 'Host: goycheashig.az' http://127.0.0.1:8080/)
[[ $code == 502 ]] && ok "prod upstream down: 502" || bad "prod upstream down: $code"
[[ "$(hdr content-security-policy "$H")" == "$FALLBACK" ]] && ok "502: fallback CSP" || bad "502: CSP — got: $(hdr content-security-policy "$H")"
common "$H" caddy-502

if [[ $fail != 0 ]]; then
  echo "== logs"; docker compose -p goyce-edge -f "$ROOT/infra/compose/edge.yml" logs --tail 20; dc logs --tail 20 api
  exit 1
fi
echo "ALL EDGE CHECKS PASSED"
