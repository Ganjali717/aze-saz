# shellcheck shell=bash
# Tailscale: admin and CI reach SSH through the tailnet only (PLAN.md §7.2).
# Joining the tailnet (`tailscale up`) is a one-time manual step by the owner,
# see runbook-server.md — this module never handles auth keys.

if [[ "$TAILSCALE_ENABLE" != 1 ]]; then
  log "TAILSCALE_ENABLE=0, skipped"
  return 0
fi

TAILSCALE_KEY_FPR="2596 A99E AAB3 3821 893C 0A79 458C A832 957F 5868"

ensure_apt_key https://pkgs.tailscale.com/stable/debian/trixie.noarmor.gpg "$TAILSCALE_KEY_FPR" \
  /usr/share/keyrings/tailscale-archive-keyring.gpg || true
ensure_apt_source /etc/apt/sources.list.d/tailscale.sources <<'EOF' || true
Types: deb
URIs: https://pkgs.tailscale.com/stable/debian
Suites: trixie
Components: main
Signed-By: /usr/share/keyrings/tailscale-archive-keyring.gpg
EOF

ensure_pkgs tailscale
ensure_enabled tailscaled

if ! is_test; then
  if tailscale status >/dev/null 2>&1; then
    log "tailnet: connected as $(tailscale ip -4 2>/dev/null | head -1)"
  else
    warn "not in the tailnet yet. Owner runs once: sudo tailscale up --advertise-tags=tag:server"
  fi
fi
