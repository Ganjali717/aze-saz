# shellcheck shell=bash
# fail2ban for sshd (journald backend), bans via firewalld (fail2ban-firewalld).
# Matters while SSH_PUBLIC=1; after that it stays as a second line.
# Tailnet and loopback are never banned.

ensure_pkgs fail2ban fail2ban-firewalld fail2ban-systemd

# The recidive jail reads fail2ban's own log, which the RPM does not create until the
# first start; the config test needs it to exist (label fixed by restorecon).
if [[ ! -f /var/log/fail2ban.log ]]; then
  install -m 600 /dev/null /var/log/fail2ban.log
  selinux_active && restorecon /var/log/fail2ban.log
  changed "/var/log/fail2ban.log"
fi

if install_file "$INFRA_DIR/files/fail2ban/jail-goyce.conf" /etc/fail2ban/jail.d/90-goyce.local 644; then
  fail2ban-client -t >/dev/null || die "fail2ban config test failed"
  svc restart fail2ban
fi
ensure_enabled fail2ban
