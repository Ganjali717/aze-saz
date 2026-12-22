# shellcheck shell=bash
# Tailscale from its RPM repository (pinned keys). Admin and CI reach SSH through
# the tailnet only (PLAN §8.1). `tailscale up` is a one-time manual step by the owner.

if [[ "$TAILSCALE_ENABLE" != 1 ]]; then
  log "TAILSCALE_ENABLE=0, skipped"
  return 0
fi

ensure_rpm_key https://pkgs.tailscale.com/stable/rhel/10/repo.gpg /etc/pki/rpm-gpg/goyce-tailscale.gpg \
  "2596 A99E AAB3 3821 893C 0A79 458C A832 957F 5868" \
  "2F62 5B3A 774B 9468 22ED DBEE B154 7A3D DAAF 03C6" || true
ensure_repo /etc/yum.repos.d/tailscale.repo <<'REPO' || true
[tailscale-stable]
name=Tailscale stable
baseurl=https://pkgs.tailscale.com/stable/rhel/10/$basearch
enabled=1
type=rpm
repo_gpgcheck=1
gpgcheck=1
gpgkey=file:///etc/pki/rpm-gpg/goyce-tailscale.gpg
REPO

ensure_pkgs tailscale
ensure_enabled tailscaled

if ! is_test; then
  if tailscale status >/dev/null 2>&1; then
    log "tailnet: connected as $(tailscale ip -4 2>/dev/null | head -1)"
  else
    warn "not in the tailnet yet. Owner runs once: sudo tailscale up --advertise-tags=tag:server"
  fi
fi
