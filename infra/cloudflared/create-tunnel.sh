#!/usr/bin/env bash
# One-time: creates the locally managed tunnel "goyce" and its DNS records.
# Run ON THE SERVER by the owner (Ganjali), after the zone is Active:
#
#   read -rs CF_API_TOKEN; export CF_API_TOKEN     # typed, never pasted into chat
#   CF_ACCOUNT_ID=… CF_ZONE_ID=… sudo -E infra/cloudflared/create-tunnel.sh
#
# Token: goyce-cf-config (PLAN §13.1) — needs Cloudflare Tunnel Edit + DNS Edit.
# Writes /etc/cloudflared/credentials.json (600, user cloudflared). Never prints the secret.
# Run after infra/server/bootstrap.sh (module 55 creates the cloudflared user).
# Idempotent: if the tunnel exists and credentials are present, it only (re)checks DNS.
set -euo pipefail
: "${CF_API_TOKEN:?}" "${CF_ACCOUNT_ID:?}" "${CF_ZONE_ID:?}"
DOMAIN=${DOMAIN:-goycheashig.az}
NAME=${TUNNEL_NAME:-goyce}
CRED_DIR=/etc/cloudflared
CRED=$CRED_DIR/credentials.json
API=https://api.cloudflare.com/client/v4
H=(-H "Authorization: Bearer $CF_API_TOKEN" -H "Content-Type: application/json")
api() { curl -sS --fail-with-body "${H[@]}" "$@"; }

id -u cloudflared >/dev/null 2>&1 || { echo "run infra/server/bootstrap.sh first (user cloudflared)" >&2; exit 1; }
install -d -m 750 -o cloudflared -g cloudflared "$CRED_DIR"
tid=$(api "$API/accounts/$CF_ACCOUNT_ID/cfd_tunnel?name=$NAME&is_deleted=false" | jq -r '.result[0].id // empty')

if [[ -z "$tid" ]]; then
  secret=$(head -c 32 /dev/urandom | base64 -w0)
  res=$(api -X POST "$API/accounts/$CF_ACCOUNT_ID/cfd_tunnel" \
        --data "$(jq -nc --arg n "$NAME" --arg s "$secret" '{name:$n, tunnel_secret:$s, config_src:"local"}')")
  tid=$(jq -r '.result.id' <<<"$res")
  umask 077
  jq -nc --arg a "$CF_ACCOUNT_ID" --arg t "$tid" --arg s "$secret" \
     '{AccountTag:$a, TunnelID:$t, TunnelSecret:$s}' > "$CRED"
  unset secret
  echo "tunnel created: $tid"
elif [[ ! -s "$CRED" ]]; then
  echo "tunnel $NAME ($tid) exists but $CRED is missing. Delete the tunnel in Zero Trust → Networks → Tunnels and rerun." >&2
  exit 1
else
  echo "tunnel exists: $tid"
fi
chmod 600 "$CRED"
chown cloudflared:cloudflared "$CRED"
systemctl enable --now goyce-cloudflared >/dev/null 2>&1 || echo "start goyce-cloudflared: sudo infra/server/bootstrap.sh 55-cloudflared"

# DNS: proxied CNAMEs to the tunnel. Never an A record with the server IP.
target="$tid.cfargotunnel.com"
for host in "$DOMAIN" "www.$DOMAIN" "staging.$DOMAIN"; do
  rec=$(api "$API/zones/$CF_ZONE_ID/dns_records?name=$host" | jq -c '.result[0] // empty')
  body=$(jq -nc --arg n "$host" --arg c "$target" '{type:"CNAME", name:$n, content:$c, proxied:true, ttl:1, comment:"goyce tunnel"}')
  if [[ -z "$rec" ]]; then
    api -X POST "$API/zones/$CF_ZONE_ID/dns_records" --data "$body" >/dev/null && echo "dns created: $host"
  elif [[ "$(jq -r '.type + " " + .content + " " + (.proxied|tostring)' <<<"$rec")" != "CNAME $target true" ]]; then
    echo "dns $host exists with other content: $(jq -r '.type + " " + .content' <<<"$rec") — fix by hand (PLAN §13.2)" >&2
  else
    echo "dns ok: $host"
  fi
done
