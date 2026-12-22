#!/usr/bin/env bash
# Server configuration for the portal VPS (goycheashig.az), Rocky Linux 10 (Arm64 or x86_64).
#
#   sudo ./bootstrap.sh              # run all modules in order
#   sudo ./bootstrap.sh 30-ssh 60-firewall   # run selected modules
#
# Idempotent: a second run must print "changed=0".
# Settings: /etc/goyce/infra.env (see config.env.example), environment overrides it.
# Runbook: docs/infra/runbook-server.md   (this file: infra/server/bootstrap.sh)

set -euo pipefail
INFRA_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=lib.sh
source "$INFRA_DIR/lib.sh"

[[ $EUID == 0 ]] || die "run as root (sudo)"

CONFIG=${GOYCE_CONFIG:-/etc/goyce/infra.env}
if [[ -f "$CONFIG" ]]; then
  # shellcheck disable=SC1090
  source "$CONFIG"
else
  log "no $CONFIG, using defaults from config.env.example"
fi

# Defaults (must match config.env.example).
: "${ADMIN_USER:=ganjali}"
: "${ADMIN_PUBKEYS_FILE:=/root/.ssh/authorized_keys}"
: "${DEPLOY_USER:=deploy}"
: "${SWAP_SIZE_MB:=2048}"
: "${SSH_PUBLIC:=1}"
: "${TAILSCALE_ENABLE:=1}"
: "${REBOOT_TIME:=04:30}"
export ADMIN_USER DEPLOY_USER

# shellcheck source=/dev/null
. /etc/os-release
if [[ ! " ${ID:-} ${ID_LIKE:-} " =~ \ (rhel|rocky|almalinux)\  || "${VERSION_ID%%.*}" != 10 ]] \
   && [[ "${GOYCE_ALLOW_ANY_OS:-0}" != 1 ]]; then
  die "expected Rocky Linux 10 (RHEL 10 family), found ${PRETTY_NAME:-unknown}"
fi

if (($#)); then
  modules=()
  for m in "$@"; do modules+=("$INFRA_DIR/modules/${m%.sh}.sh"); done
else
  modules=("$INFRA_DIR"/modules/[0-9][0-9]-*.sh)
fi

for m in "${modules[@]}"; do
  [[ -f "$m" ]] || die "no such module: $m"
  MODULE=$(basename "$m" .sh)
  log "start"
  # shellcheck source=/dev/null
  source "$m"
done

MODULE=main
log "done: changed=$CHANGED"
