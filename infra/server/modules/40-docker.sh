# shellcheck shell=bash
# Docker Engine + Compose v2 from the official Docker repository (pinned key).

DOCKER_KEY_FPR="9DC8 5822 9FC7 DD38 854A E2D8 8D81 803C 0EBF CD88"

ensure_apt_key https://download.docker.com/linux/debian/gpg "$DOCKER_KEY_FPR" \
  /etc/apt/keyrings/docker.asc || true
ensure_apt_source /etc/apt/sources.list.d/docker.sources <<EOF || true
Types: deb
URIs: https://download.docker.com/linux/debian
Suites: trixie
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF

ensure_pkgs docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# Log rotation, default publish address 127.0.0.1 (a container port published
# without an explicit IP never reaches the internet past UFW), live-restore so
# daemon upgrades do not stop containers.
if install_file "$INFRA_DIR/files/docker/daemon.json" /etc/docker/daemon.json 644; then
  svc restart docker
fi
ensure_enabled docker
ensure_group_member "$DEPLOY_USER" docker

# Guard: nothing may publish on 0.0.0.0/:: — Docker's iptables rules bypass UFW.
if ! is_test && command -v docker >/dev/null; then
  exposed=$(docker ps --format '{{.Names}} {{.Ports}}' | grep -E '(0\.0\.0\.0|\[::\]|:::)[0-9]*:[0-9]+->' || true)
  [[ -z "$exposed" ]] || warn "containers published on all interfaces (bypass UFW!): $exposed"
fi
