#!/usr/bin/env bash
# Executed inside the throw-away debian:13 container by container-test.sh.
# Never run this on a real server.
set -euo pipefail
B=/opt/goyce/infra/server/bootstrap.sh
FAILED=0
pass() { printf '  PASS  %s\n' "$1"; }
fail() { printf '  FAIL  %s\n' "$1"; FAILED=1; }
ok()      { local d=$1; shift; if "$@" >/dev/null 2>&1; then pass "$d"; else fail "$d"; fi; }
refused() { local d=$1; shift; if "$@" >/dev/null 2>&1; then fail "$d"; else pass "$d"; fi; }
in_groups() { grep -qx -- "$2" <<<"$(id -nG "$1" | tr ' ' '\n')"; }
changed0()  { grep -q 'done: changed=0$' "$1"; }

echo "== setup: fake VPS (root key as ordered at Netcup)"
apt-get update -q >/dev/null
DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends \
  openssh-client iproute2 procps ca-certificates >/dev/null
if [[ -f /tmp/extra-ca.crt ]]; then   # test-environment TLS proxy only
  cp /tmp/extra-ca.crt /usr/local/share/ca-certificates/test-proxy.crt
  update-ca-certificates >/dev/null 2>&1
fi
install -d -m 700 /root/.ssh
ssh-keygen -q -t ed25519 -N '' -f /tmp/admin_key -C test-admin
cp /tmp/admin_key.pub /root/.ssh/authorized_keys

echo "== run 1"
if $B > /tmp/run1.log 2>&1; then pass "run 1: $(tail -1 /tmp/run1.log)"; else cat /tmp/run1.log; fail "run 1"; exit 1; fi

echo "== run 2 (idempotency)"
$B > /tmp/run2.log 2>&1 || { cat /tmp/run2.log; fail "run 2"; exit 1; }
if changed0 /tmp/run2.log; then pass "run 2: changed=0"; else grep changed /tmp/run2.log; fail "run 2 changed something"; fi

echo "== SSH"
/usr/sbin/sshd -E /tmp/sshd.log
sleep 1
O=(-n -o BatchMode=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o ConnectTimeout=5 -o LogLevel=ERROR)
ok      "admin key login + sudo"        ssh "${O[@]}" -i /tmp/admin_key ganjali@127.0.0.1 'sudo -n true'
refused "root login refused"            ssh "${O[@]}" -i /tmp/admin_key root@127.0.0.1 true
refused "deploy without its key refused" ssh "${O[@]}" -i /tmp/admin_key deploy@127.0.0.1 true
refused "password auth refused"         ssh "${O[@]}" -o PubkeyAuthentication=no \
          -o PreferredAuthentications=password,keyboard-interactive ganjali@127.0.0.1 true
refused "deploy has no sudo"            in_groups deploy sudo
ok      "deploy in docker group"        in_groups deploy docker
ok      "sudoers mode 440"              test "$(stat -c '%a' /etc/sudoers.d/90-goyce-admin)" = 440
ok      "authorized_keys mode 600"      test "$(stat -c '%a' /home/ganjali/.ssh/authorized_keys)" = 600

echo "== ssh-audit"
ssh-audit -n 127.0.0.1 > /tmp/audit.txt 2>&1 || true
refused "ssh-audit: no [fail]"          grep -q '\[fail\]' /tmp/audit.txt
echo "  info  ssh-audit warnings: $(grep -c '\[warn\]' /tmp/audit.txt || true)"

echo "== fail2ban"
ok "fail2ban config test"               fail2ban-client -t

echo "== UFW"
rules=$(ufw show added)
ok      "tailscale0 allowed"            grep -q "allow in on tailscale0" <<<"$rules"
ok      "public SSH rate-limited (SSH_PUBLIC=1)" grep -q "limit 22/tcp comment 'goyce-ssh-public'" <<<"$rules"
ok      "default inbound DROP"          grep -q 'DEFAULT_INPUT_POLICY="DROP"' /etc/default/ufw
refused "80/443 closed (Cloudflare Tunnel)" grep -Eq "(^| )(80|443)(/tcp)?( |$)|port (80|443)" <<<"$rules"

SSH_PUBLIC=0 $B 60-firewall > /tmp/run3.log 2>&1 || { cat /tmp/run3.log; fail "SSH_PUBLIC=0 run"; }
refused "SSH_PUBLIC=0 removes public SSH rule" grep -q goyce-ssh-public <<<"$(ufw show added)"
$B > /tmp/run4.log 2>&1
$B > /tmp/run5.log 2>&1
ok "back to SSH_PUBLIC=1, rerun changed=0" changed0 /tmp/run5.log

echo "== versions"
# shellcheck source=/dev/null
. /etc/os-release; echo "  $PRETTY_NAME"
echo "  $(sshd -V 2>&1 | head -1)"
echo "  $(docker --version)"; echo "  $(docker compose version)"
echo "  tailscale $(tailscale version 2>/dev/null | head -1)"

if [[ $FAILED == 0 ]]; then echo "ALL CHECKS PASSED"; else echo "SOME CHECKS FAILED"; exit 1; fi
