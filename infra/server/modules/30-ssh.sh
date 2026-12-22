# shellcheck shell=bash
# sshd hardening via a drop-in that sorts before the RHEL drop-in (50-redhat.conf,
# which pulls in crypto-policies): in sshd the first value wins.
# Host keys: RHEL's sshd-keygen recreates missing default keys at boot, so we do not
# delete any; the drop-in simply offers only ed25519 and RSA (HostKey lines).

ensure_pkgs openssh-server

if [[ ! -f /etc/ssh/ssh_host_ed25519_key || ! -f /etc/ssh/ssh_host_rsa_key ]]; then
  ssh-keygen -A >/dev/null
  changed "missing host keys generated"
fi

ssh_conf_changed=0
if write_file /etc/ssh/sshd_config.d/10-goyce-hardening.conf 600 \
     < <(render_template "$INFRA_DIR/files/ssh/10-goyce-hardening.conf"); then
  ssh_conf_changed=1
fi

# Validate before any reload: a broken sshd config on a remote box is a lockout.
sshd -t || die "sshd -t failed, config NOT applied — fix files/ssh and rerun"

if [[ $ssh_conf_changed == 1 ]]; then
  svc reload sshd
fi
