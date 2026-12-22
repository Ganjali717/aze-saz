# shellcheck shell=bash
# Users:
#   $ADMIN_USER  — Ganjali, group wheel (sudo), his SSH key(s). Replaces root login.
#   $DEPLOY_USER — CI deploy, no sudo, no password. Joins the docker group in 40-docker.
#                  Its authorized_keys (forced command) is managed at stage I3.

# --- Admin ---------------------------------------------------------------------
[[ -s "$ADMIN_PUBKEYS_FILE" ]] || die "$ADMIN_PUBKEYS_FILE is empty: no admin key, refusing (would lock you out)"
grep -qE '^(ssh-ed25519|ssh-rsa|ecdsa-sha2-[a-z0-9]+|sk-ssh-ed25519@openssh\.com) ' "$ADMIN_PUBKEYS_FILE" \
  || die "$ADMIN_PUBKEYS_FILE has no SSH public key"

if ! id -u "$ADMIN_USER" >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash "$ADMIN_USER"
  changed "user $ADMIN_USER"
fi
ensure_group_member "$ADMIN_USER" wheel

admin_home=$(getent passwd "$ADMIN_USER" | cut -d: -f6)
if [[ "$(stat -c '%a' "$admin_home/.ssh" 2>/dev/null)" != 700 ]]; then
  install -d -m 700 -o "$ADMIN_USER" -g "$ADMIN_USER" "$admin_home/.ssh"
  changed "$admin_home/.ssh"
fi
install_file "$ADMIN_PUBKEYS_FILE" "$admin_home/.ssh/authorized_keys" 600 "$ADMIN_USER:$ADMIN_USER" || true

# Key-only login and no password set, so sudo cannot ask for one.
# Decision recorded in runbook-server.md ("Почему NOPASSWD").
tmp=$(mktemp)
printf '# Managed by infra/server/modules/20-users.sh\n%s ALL=(ALL:ALL) NOPASSWD: ALL\n' "$ADMIN_USER" > "$tmp"
visudo -cqf "$tmp" || die "sudoers syntax check failed"
install_file "$tmp" /etc/sudoers.d/90-goyce-admin 440 || true
rm -f "$tmp"

# --- Deploy --------------------------------------------------------------------
if ! id -u "$DEPLOY_USER" >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash "$DEPLOY_USER"   # password stays locked
  changed "user $DEPLOY_USER"
fi
if grep -qx wheel <<<"$(id -nG "$DEPLOY_USER" | tr ' ' '\n')"; then
  gpasswd -d "$DEPLOY_USER" wheel >/dev/null
  changed "$DEPLOY_USER removed from wheel"
fi
deploy_home=$(getent passwd "$DEPLOY_USER" | cut -d: -f6)
if [[ "$(stat -c '%a' "$deploy_home/.ssh" 2>/dev/null)" != 700 ]]; then
  install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$deploy_home/.ssh"
  changed "$deploy_home/.ssh"
fi
if [[ ! -e "$deploy_home/.ssh/authorized_keys" ]]; then
  install -m 600 -o "$DEPLOY_USER" -g "$DEPLOY_USER" /dev/null "$deploy_home/.ssh/authorized_keys"
  changed "$deploy_home/.ssh/authorized_keys (empty, filled at I3)"
fi
