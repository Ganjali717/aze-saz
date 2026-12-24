# shellcheck shell=bash
# cloudflared from Cloudflare's RPM repository (pinned keys), run by systemd on the
# host as an unprivileged user. Ingress config comes from git (infra/cloudflared);
# the tunnel credentials are created once by infra/cloudflared/create-tunnel.sh.
# The service starts only when the credentials exist.

ensure_rpm_key https://pkg.cloudflare.com/cloudflare-ascii-pubkey.gpg /etc/pki/rpm-gpg/goyce-cloudflare.gpg \
  "CC94 B39C 77AE 7342 A68B 8962 8A68 2D30 8D4E 5E73" \
  "06C8 9DB3 B80A 8F43 4969 7C76 029E 1444 B7D9 F50F" || true
ensure_repo /etc/yum.repos.d/cloudflared.repo <<'REPO' || true
[cloudflared-stable]
name=cloudflared-stable
baseurl=https://pkg.cloudflare.com/cloudflared/rpm
enabled=1
type=rpm
gpgcheck=1
gpgkey=file:///etc/pki/rpm-gpg/goyce-cloudflare.gpg
REPO

ensure_pkgs cloudflared

if ! id -u cloudflared >/dev/null 2>&1; then
  useradd --system --no-create-home --home-dir /nonexistent --shell /sbin/nologin cloudflared
  changed "system user cloudflared"
fi
if [[ "$(stat -c '%a %U' /etc/cloudflared 2>/dev/null)" != "750 cloudflared" ]]; then
  install -d -m 750 -o cloudflared -g cloudflared /etc/cloudflared
  changed "/etc/cloudflared"
fi
cfg_changed=0
# `cloudflared tunnel run` needs the tunnel ID in the config (credentials-file alone is
# not enough). The ID is not secret but stays out of git: take it from the credentials.
cfg_src="$INFRA_DIR/../cloudflared/config.yml"
if [[ -s /etc/cloudflared/credentials.json ]]; then
  tid=$(jq -r '.TunnelID // empty' /etc/cloudflared/credentials.json)
  [[ "$tid" =~ ^[0-9a-f-]{36}$ ]] || die "TunnelID missing or malformed in /etc/cloudflared/credentials.json"
  cfg_tmp=$(mktemp)
  { printf 'tunnel: %s\n' "$tid"; cat "$cfg_src"; } > "$cfg_tmp"
  install_file "$cfg_tmp" /etc/cloudflared/config.yml 640 cloudflared:cloudflared && cfg_changed=1
  rm -f "$cfg_tmp"
else
  install_file "$cfg_src" /etc/cloudflared/config.yml 640 cloudflared:cloudflared && cfg_changed=1
fi
unit_changed=0
install_file "$INFRA_DIR/files/systemd/goyce-cloudflared.service" \
  /etc/systemd/system/goyce-cloudflared.service 644 && unit_changed=1
if [[ $unit_changed == 1 ]]; then svc daemon-reload; fi

if [[ -s /etc/cloudflared/credentials.json ]]; then
  ensure_enabled goyce-cloudflared
  # if/fi, not `[[ … ]] && …`: as the last command of a sourced module a false test
  # would end bootstrap (set -e) silently and skip the modules after this one.
  if [[ $cfg_changed == 1 || $unit_changed == 1 ]]; then svc restart goyce-cloudflared; fi
else
  log "no /etc/cloudflared/credentials.json yet — run infra/cloudflared/create-tunnel.sh (I2); service not started"
fi
