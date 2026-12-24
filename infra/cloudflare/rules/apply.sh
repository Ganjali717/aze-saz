#!/usr/bin/env bash
# Applies zone configuration as code: rulesets (custom WAF rules, rate limit,
# cache rules, response headers, redirects) and zone settings.
# Bot Fight Mode is OFF by decision (DECISIONS 24.12) and only opt-in: BOT_FIGHT=1.
#
#   ./apply.sh                 # dry run: prints what would be sent (default)
#   APPLY=1 ./apply.sh         # really apply
#
# Needs: CF_API_TOKEN (never in git/chat — GitHub secret CF_CONFIG_TOKEN),
#        CF_ZONE_ID, DOMAIN (default goycheashig.az). Tools: curl, jq.
# Idempotent: each phase entrypoint is replaced as a whole (PUT), settings are
# set to fixed values. Rules created by hand in the dashboard for the same
# phases are overwritten — the files in this folder are the source of truth.
set -euo pipefail
cd "$(dirname "$0")"

APPLY=${APPLY:-0}
DOMAIN=${DOMAIN:-goycheashig.az}
API=https://api.cloudflare.com/client/v4
[[ "$DOMAIN" =~ ^[a-z0-9.-]+$ ]] || { echo "bad DOMAIN" >&2; exit 1; }
if [[ $APPLY == 1 ]]; then
  : "${CF_API_TOKEN:?CF_API_TOKEN is required}" "${CF_ZONE_ID:?CF_ZONE_ID is required}"
fi

render() {   # FILE → JSON body without "_" keys, ${DOMAIN} substituted
  sed "s/\${DOMAIN}/$DOMAIN/g" "$1" | jq 'del(._phase, ._note) | with_entries(select(.key | startswith("_") | not))'
}

cf() {   # METHOD PATH [BODY]
  local method=$1 path=$2 body=${3:-}
  if [[ $APPLY != 1 ]]; then
    printf '\n--- DRY RUN %s %s\n' "$method" "$path"
    [[ -n "$body" ]] && jq -c . <<<"$body" | cut -c1-400
    return 0
  fi
  local out
  out=$(curl -sS --fail-with-body -X "$method" "$API$path" \
        -H "Authorization: Bearer $CF_API_TOKEN" -H "Content-Type: application/json" \
        ${body:+--data "$body"}) || { echo "FAILED $method $path: $out" >&2; return 1; }
  jq -e '.success == true' >/dev/null <<<"$out" || { echo "FAILED $method $path: $out" >&2; return 1; }
  echo "ok $method $path"
}

# 1. Rulesets per phase
for f in [0-9][0-9]-*.json; do
  phase=$(jq -r '._phase' "$f")
  body=$(render "$f")
  echo "== $f → $phase ($(jq '.rules | length' <<<"$body") rules)"
  cf PUT "/zones/${CF_ZONE_ID:-ZONE}/rulesets/phases/$phase/entrypoint" "$body"
done

# 2. Zone settings
echo "== zone settings"
while IFS=$'\t' read -r id value; do
  cf PATCH "/zones/${CF_ZONE_ID:-ZONE}/settings/$id" "{\"value\": $value}"
done < <(jq -r '.settings | to_entries[] | [.key, (.value | tojson)] | @tsv' zone-settings.json)

# 3. Bot Fight Mode — off by decision (DECISIONS 24.12): WAF + rate limit + Turnstile
# cover the site; on Free BFM cannot be skipped per path and injects JS (CSP).
# The API also refuses it while «JavaScript detections» is off. Opt-in only.
if [[ "${BOT_FIGHT:-0}" == 1 ]]; then
  echo "== bot management (BOT_FIGHT=1)"
  cf PUT "/zones/${CF_ZONE_ID:-ZONE}/bot_management" '{"fight_mode": true, "enable_js": true}'
else
  echo "== bot management: skipped (Bot Fight Mode stays off; BOT_FIGHT=1 to enable)"
fi

[[ $APPLY == 1 ]] && echo "applied" || echo $'\nDry run only. Set APPLY=1 to apply.'
