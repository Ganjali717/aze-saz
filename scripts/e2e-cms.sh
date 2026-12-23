#!/bin/sh
# The CMS editor in a browser against the real API and PostgreSQL
# (frontend/e2e-cms): creates and saves an item of every kind, first in a
# database without items, then again next to the sample ones. Needs
# MIGRATE_DATABASE_URL and DATABASE_URL (EMPTY throwaway database!),
# frontend/dist, Go and an installed Playwright Chromium.
#   sh scripts/e2e-cms.sh
set -eu
cd "$(dirname "$0")/.."
: "${MIGRATE_DATABASE_URL:?}" "${DATABASE_URL:?}"
work="$(mktemp -d)"
pid=""
trap '[ -z "$pid" ] || kill "$pid" 2>/dev/null || true; rm -rf "$work"' EXIT
export APP_ENV=development MEDIA_DIR="$work/media" API_ADDR=127.0.0.1:4175 WEB_DIR="$PWD/frontend/dist"
# Random for this run, never printed.
AUTH_KEY="$(openssl rand -hex 32)"; DEV_DEMO_PASSWORD="$(openssl rand -hex 12)"
export AUTH_KEY DEV_DEMO_PASSWORD

(cd backend && go build -o "$work/api" ./cmd/api)
export E2E_API_BIN="$work/api"
"$work/api" migrate up
"$work/api" reference sync

run() { # NAME: new test users (a TOTP code works once), server, tests
	DEV_DEMO_TOTP_SECRET="$(openssl rand 20 | base32 | tr -d '=\n')"; export DEV_DEMO_TOTP_SECRET
	"$work/api" dev users
	"$work/api" serve >"$work/api.log" 2>&1 &
	pid=$!
	for i in $(seq 60); do
		curl -fsS "http://$API_ADDR/api/v1/health" >/dev/null 2>&1 && break
		[ "$i" -lt 60 ] || { echo "e2e-cms: the server did not start"; tail -n 50 "$work/api.log"; exit 1; }
		sleep 1
	done
	(cd frontend && E2E_RUN="$1" npx playwright test -c playwright.cms.config.ts) || { grep -v 'msg=request' "$work/api.log" | tail -n 30; exit 1; }
	kill "$pid"; wait "$pid" 2>/dev/null || true; pid=""
}
run bos
"$work/api" seed
run numune
