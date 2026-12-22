#!/usr/bin/env bash
# Runs infra/server/bootstrap.sh in a throw-away rockylinux:10 container (GOYCE_TEST=1:
# no systemd, no kernel changes) and checks:
#   1. first run succeeds; 2. second run reports changed=0 (idempotency);
#   3. SSH: admin key login + sudo works, root / password / keyless logins fail;
#   4. ssh-audit has no failures; 5. fail2ban config is valid;
#   6. firewalld: public zone has nothing but ssh (while SSH_PUBLIC=1); tailscale0 trusted; toggle reconciled.
# Usage: infra/server/test/container-test.sh [image]   (default rockylinux:10)
# TEST_EXTRA_CA=/path/ca.crt — extra CA for a TLS-intercepting proxy in the test
# environment only (never used on the server).
set -euo pipefail
IMAGE=${1:-quay.io/rockylinux/rockylinux:10}
INFRA=$(cd "$(dirname "$0")/.." && pwd)

extra=()
[[ -n "${TEST_EXTRA_CA:-}" ]] && extra=(-v "$TEST_EXTRA_CA:/tmp/extra-ca.crt:ro")
# Test only files git tracks (as on the server after git clone): an ignored or
# untracked file must not make the test pass.
REPO=$(git -C "$INFRA" rev-parse --show-toplevel)
SNAP=$(mktemp -d); trap 'rm -rf "$SNAP"' EXIT
git -C "$REPO" ls-files -z --cached -- infra | (cd "$REPO" && xargs -0 cp --parents -t "$SNAP")
docker run --rm -v "$SNAP/infra:/opt/goyce/infra:ro" "${extra[@]}" -e GOYCE_TEST=1 "$IMAGE" \
  bash /opt/goyce/infra/server/test/in-container.sh </dev/null
