# shellcheck shell=bash
# sshd hardening via a drop-in that sorts before Debian/cloud-init drop-ins
# (in sshd the first value wins).

ensure_pkgs openssh-server

# Remove host key types we do not offer (ECDSA); keep ed25519 + RSA.
for f in /etc/ssh/ssh_host_ecdsa_key /etc/ssh/ssh_host_ecdsa_key.pub; do
  if [[ -e "$f" ]]; then rm -f "$f"; changed "removed $f"; fi
done
if [[ ! -f /etc/ssh/ssh_host_ed25519_key ]]; then
  ssh-keygen -q -t ed25519 -N '' -f /etc/ssh/ssh_host_ed25519_key
  changed "ed25519 host key"
fi

ssh_conf_changed=0
if write_file /etc/ssh/sshd_config.d/10-goyce-hardening.conf 644 \
     < <(render_template "$INFRA_DIR/files/ssh/10-goyce-hardening.conf"); then
  ssh_conf_changed=1
fi

# Validate before any reload: a broken sshd config on a remote box is a lockout.
install -d -m 755 /run/sshd
sshd -t || die "sshd -t failed, config NOT applied — fix files/ssh and rerun"

if [[ $ssh_conf_changed == 1 ]]; then
  svc reload ssh
fi
