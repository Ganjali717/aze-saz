# shellcheck shell=bash
# Base system: EPEL, packages, UTC, NTP (chrony), dnf-automatic security updates,
# journald limit, sysctl, swap.

# EPEL (fail2ban, ssh-audit) — signed by the Rocky/EPEL keys shipped with epel-release.
ensure_pkgs epel-release
ensure_pkgs ca-certificates curl gnupg2 jq sudo less vim-minimal tar \
            chrony dnf-automatic policycoreutils-python-utils ssh-audit iproute

# --- Time: UTC + chrony -----------------------------------------------------------
if [[ "$(readlink -f /etc/localtime)" != /usr/share/zoneinfo/UTC ]]; then
  ln -sf ../usr/share/zoneinfo/UTC /etc/localtime
  changed "timezone UTC"
fi
ensure_enabled chronyd

# --- dnf-automatic: security updates daily at REBOOT_TIME, reboot when needed -----
install_file "$INFRA_DIR/files/dnf/automatic.conf" /etc/dnf/automatic.conf 644 || true
if write_file /etc/systemd/system/dnf-automatic.timer.d/10-goyce.conf 644 \
     < <(render_template "$INFRA_DIR/files/systemd/dnf-automatic-timer.conf"); then
  svc daemon-reload
fi
ensure_enabled dnf-automatic.timer

# --- journald: cap disk usage ---------------------------------------------------
if install_file "$INFRA_DIR/files/systemd/journald-goyce.conf" \
                /etc/systemd/journald.conf.d/90-goyce.conf 644; then
  svc restart systemd-journald
fi

# --- sysctl -----------------------------------------------------------------------
if install_file "$INFRA_DIR/files/sysctl/90-goyce.conf" /etc/sysctl.d/90-goyce.conf 644; then
  if is_test; then log "test: skipped sysctl --system"; else sysctl --system >/dev/null; fi
fi

# --- Swap file (with the SELinux swapfile_t label) ---------------------------------
if is_test; then
  log "test: skipped swap (${SWAP_SIZE_MB} MB)"
else
  if [[ ! -f /swapfile ]]; then
    dd if=/dev/zero of=/swapfile bs=1M count="$SWAP_SIZE_MB" status=none   # xfs: no holes allowed
    chmod 600 /swapfile
    mkswap /swapfile >/dev/null
    changed "/swapfile ${SWAP_SIZE_MB} MB"
  fi
  if selinux_active; then
    if ! semanage fcontext -l -C 2>/dev/null | grep -q '^/swapfile '; then
      semanage fcontext -a -t swapfile_t '/swapfile'
      changed "SELinux fcontext swapfile_t for /swapfile"
    fi
    if [[ "$(stat -c %C /swapfile | cut -d: -f3)" != swapfile_t ]]; then
      restorecon /swapfile
      changed "restorecon /swapfile"
    fi
  fi
  if ! grep -q '^/swapfile ' /etc/fstab; then
    echo '/swapfile none swap defaults 0 0' >> /etc/fstab
    changed "/etc/fstab swap entry"
  fi
  if ! grep -qx /swapfile <<<"$(swapon --show=NAME --noheadings)"; then
    swapon /swapfile
    changed "swap on"
  fi
fi

# --- SELinux must be Enforcing (decision EM) ---------------------------------------
# Some provider images ship SELinux Permissive. Permissive keeps labels, so switching
# to Enforcing is safe after restoring labels on the paths that guard SSH login.
# Disabled is different: it needs a full relabel and a reboot — done by hand.
if ! is_test; then
  selinux_active || die "SELinux is disabled — set SELINUX=enforcing in /etc/selinux/config, touch /.autorelabel, reboot, rerun"
  if grep -qE '(^| )(selinux=0|enforcing=0)( |$)' /proc/cmdline; then
    die "kernel cmdline has selinux=0 or enforcing=0 — remove it: grubby --update-kernel=ALL --remove-args='selinux enforcing', reboot, rerun"
  fi
  if ! grep -qx 'SELINUX=enforcing' /etc/selinux/config; then
    sed -i 's/^SELINUX=.*/SELINUX=enforcing/' /etc/selinux/config
    changed "/etc/selinux/config SELINUX=enforcing"
  fi
  if [[ "$(getenforce)" != Enforcing ]]; then
    restorecon -R /root/.ssh /home /etc/ssh /etc/goyce 2>/dev/null || true
    setenforce 1
    changed "SELinux Enforcing (was Permissive)"
  fi
fi
