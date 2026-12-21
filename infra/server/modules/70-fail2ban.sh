# shellcheck shell=bash
# fail2ban for sshd (journald backend: Debian 13 has no /var/log/auth.log).
# Matters while SSH_PUBLIC=1; after that it stays as a second line.
# Tailnet and loopback are never banned.

ensure_pkgs fail2ban python3-systemd

if install_file "$INFRA_DIR/files/fail2ban/jail.local" /etc/fail2ban/jail.d/90-goyce.local 644; then
  fail2ban-client -t >/dev/null || die "fail2ban config test failed"
  svc restart fail2ban
fi
ensure_enabled fail2ban
