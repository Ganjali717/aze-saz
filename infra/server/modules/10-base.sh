# shellcheck shell=bash
# Base system: packages, UTC, NTP, unattended upgrades, journald limit, sysctl, swap.

ensure_pkgs ca-certificates curl gnupg jq sudo less vim-tiny \
            systemd-timesyncd unattended-upgrades ssh-audit

# --- Time: UTC + systemd-timesyncd ------------------------------------------
if [[ "$(readlink -f /etc/localtime)" != /usr/share/zoneinfo/Etc/UTC ]]; then
  ln -sf /usr/share/zoneinfo/Etc/UTC /etc/localtime
  changed "timezone UTC"
fi
if [[ "$(cat /etc/timezone 2>/dev/null)" != Etc/UTC ]]; then
  echo Etc/UTC > /etc/timezone
  changed "/etc/timezone"
fi
ensure_enabled systemd-timesyncd

# --- Unattended upgrades: Debian security + Tailscale, reboot at night ------
write_file /etc/apt/apt.conf.d/20auto-upgrades 644 <<'EOF' || true
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF
# Process substitution, not a pipe: write_file must run in this shell to count changes.
write_file /etc/apt/apt.conf.d/52goyce-unattended-upgrades 644 \
  < <(render_template "$INFRA_DIR/files/apt/52goyce-unattended-upgrades") || true
ensure_enabled unattended-upgrades

# --- journald: cap disk usage ---------------------------------------------------
if install_file "$INFRA_DIR/files/systemd/journald-goyce.conf" \
                /etc/systemd/journald.conf.d/90-goyce.conf 644; then
  svc restart systemd-journald
fi

# --- sysctl -----------------------------------------------------------------------
if install_file "$INFRA_DIR/files/sysctl/90-goyce.conf" /etc/sysctl.d/90-goyce.conf 644; then
  if is_test; then log "test: skipped sysctl --system"; else sysctl --system >/dev/null; fi
fi

# --- Swap file --------------------------------------------------------------------
if is_test; then
  log "test: skipped swap (${SWAP_SIZE_MB} MB)"
else
  if [[ ! -f /swapfile ]]; then
    fallocate -l "${SWAP_SIZE_MB}M" /swapfile
    chmod 600 /swapfile
    mkswap /swapfile >/dev/null
    changed "/swapfile ${SWAP_SIZE_MB} MB"
  fi
  if ! grep -q '^/swapfile ' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
    changed "/etc/fstab swap entry"
  fi
  if ! grep -qx /swapfile <<<"$(swapon --show=NAME --noheadings)"; then
    swapon /swapfile
    changed "swap on"
  fi
fi
