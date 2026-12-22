# shellcheck shell=bash
# Docker Engine + Compose v2 from the official Docker repository for RHEL (pinned key).
# SELinux stays Enforcing: container-selinux comes as a dependency, the daemon runs
# with selinux-enabled, bind mounts use :Z (private) or :z (shared) labels in compose.

ensure_rpm_key https://download.docker.com/linux/rhel/gpg /etc/pki/rpm-gpg/goyce-docker.gpg \
  "060A 61C5 1B55 8A7F 742B 77AA C52F EB6B 621E 9F35" || true
ensure_repo /etc/yum.repos.d/docker-ce.repo <<'REPO' || true
[docker-ce-stable]
name=Docker CE Stable - $basearch
baseurl=https://download.docker.com/linux/rhel/$releasever/$basearch/stable
enabled=1
gpgcheck=1
gpgkey=file:///etc/pki/rpm-gpg/goyce-docker.gpg
REPO

ensure_pkgs container-selinux docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# Log rotation, default publish address 127.0.0.1, live-restore, no-new-privileges,
# SELinux labels for containers.
if install_file "$INFRA_DIR/files/docker/daemon.json" /etc/docker/daemon.json 644; then
  svc restart docker
fi
ensure_enabled docker
ensure_group_member "$DEPLOY_USER" docker

# Guard: nothing may publish on 0.0.0.0/:: (all inbound is closed anyway).
if ! is_test && command -v docker >/dev/null; then
  exposed=$(docker ps --format '{{.Names}} {{.Ports}}' | grep -E '(0\.0\.0\.0|\[::\]|:::)[0-9]*:[0-9]+->' || true)
  [[ -z "$exposed" ]] || warn "containers published on all interfaces: $exposed"
fi
