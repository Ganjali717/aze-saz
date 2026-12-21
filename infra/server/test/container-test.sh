#!/usr/bin/env bash
# Runs infra/server/bootstrap.sh in a throw-away debian:13 container (GOYCE_TEST=1:
# no systemd, no kernel changes) and checks:
#   1. first run succeeds; 2. second run reports changed=0 (idempotency);
#   3. SSH: admin key login + sudo works, root / password / keyless logins fail;
#   4. ssh-audit has no failures; 5. fail2ban config is valid;
#   6. UFW: inbound closed except tailnet; 80/443 closed; SSH toggle is reconciled.
# Usage: infra/server/test/container-test.sh [image]   (default debian:13)
# TEST_EXTRA_CA=/path/ca.crt — extra CA for a TLS-intercepting proxy in the test
# environment only (never used on the server).
set -euo pipefail
IMAGE=${1:-debian:13}
INFRA=$(cd "$(dirname "$0")/.." && pwd)

extra=()
[[ -n "${TEST_EXTRA_CA:-}" ]] && extra=(-v "$TEST_EXTRA_CA:/tmp/extra-ca.crt:ro")
docker run --rm -v "$INFRA:/opt/goyce/infra/server:ro" "${extra[@]}" -e GOYCE_TEST=1 "$IMAGE" \
  bash /opt/goyce/infra/server/test/in-container.sh </dev/null
