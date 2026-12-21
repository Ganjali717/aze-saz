# shellcheck shell=bash
# UFW: inbound is closed. Web traffic arrives through Cloudflare Tunnel
# (outbound connection from cloudflared), so 80/443 are NOT open (PLAN.md §7.1).
#   tailscale0 — everything (SSH for admin and CI)
#   41641/udp  — Tailscale direct (peer-to-peer) connections
#   22/tcp     — public, rate-limited, only while SSH_PUBLIC=1 (initial bootstrap)
# Every rule carries a comment starting with "goyce-"; goyce rules that are no
# longer desired are deleted, foreign rules are left alone. Containers publish
# on 127.0.0.1 only (daemon.json "ip"), so Docker's iptables never opens a port.

ensure_pkgs ufw iproute2

# --- Desired rule set (exactly as `ufw show added` prints it) ------------------
desired=()
if [[ "$TAILSCALE_ENABLE" == 1 ]]; then
  desired+=("allow in on tailscale0 comment 'goyce-tailscale'")
  desired+=("allow 41641/udp comment 'goyce-tailscale-udp'")
fi
if [[ "$SSH_PUBLIC" == 1 ]]; then
  desired+=("limit 22/tcp comment 'goyce-ssh-public'")
else
  # Lockout guard: close public SSH only when tailnet SSH provably works.
  if ! is_test; then
    [[ "$TAILSCALE_ENABLE" == 1 ]] || die "SSH_PUBLIC=0 needs TAILSCALE_ENABLE=1"
    tailscale status >/dev/null 2>&1 || die "SSH_PUBLIC=0 but tailscale is not up — refusing (lockout)"
    # Proof: an established SSH session from a Tailscale address
    # (100.64.0.0/10 or fd7a:115c:a1e0::/48). SSH_CONNECTION is useless here: sudo drops it.
    ts_sessions=$(ss -Htn state established '( sport = :22 )' | awk '{print $4}' \
      | grep -cE '^(100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.|\[fd7a:115c:a1e0:)' || true)
    if [[ "$ts_sessions" == 0 ]]; then
      die "SSH_PUBLIC=0 but no SSH session over Tailscale is open — connect via the tailnet first (lockout guard)"
    fi
  fi
fi

# --- Defaults --------------------------------------------------------------------
set_default() {   # KEY VALUE in /etc/default/ufw
  if ! grep -q "^$1=\"$2\"" /etc/default/ufw; then
    sed -i "s/^$1=.*/$1=\"$2\"/" /etc/default/ufw
    changed "/etc/default/ufw $1=$2"
  fi
}
set_default IPV6 yes
set_default DEFAULT_INPUT_POLICY DROP
set_default DEFAULT_OUTPUT_POLICY ACCEPT

# --- Reconcile ------------------------------------------------------------------
current=$(ufw show added 2>/dev/null | sed -n "s/^ufw //p")
for rule in "${desired[@]}"; do
  if ! grep -qxF -- "$rule" <<<"$current"; then
    eval "ufw $rule" >/dev/null   # rules are constants defined above
    changed "ufw $rule"
  fi
done
while IFS= read -r rule; do
  [[ -z "$rule" || "$rule" != *"comment 'goyce-"* ]] && continue
  if ! grep -qxF -- "$rule" < <(printf '%s\n' "${desired[@]}"); then
    eval "ufw delete $rule" >/dev/null
    changed "ufw delete $rule"
  fi
done <<<"$current"

# --- Enable ------------------------------------------------------------------------
if is_test; then
  log "test: skipped ufw enable"
elif ! grep -q '^Status: active' <<<"$(ufw status)"; then
  ufw --force enable >/dev/null
  changed "ufw enabled"
fi
