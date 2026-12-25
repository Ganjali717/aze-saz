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
# As behind Cloudflare: a test that is several people sends an address for each.
export TRUSTED_PROXY=cloudflare
export APP_ENV=development BASE_URL=http://127.0.0.1:4175 MEDIA_DIR="$work/media" API_ADDR=127.0.0.1:4175 WEB_DIR="$PWD/frontend/dist"
# Random for this run, never printed.
AUTH_KEY="$(openssl rand -hex 32)"; DEV_DEMO_PASSWORD="$(openssl rand -hex 12)"
DEV_DEMO_TOTP_SECRET="$(openssl rand 20 | base32 | tr -d '=\n')"
export AUTH_KEY DEV_DEMO_PASSWORD DEV_DEMO_TOTP_SECRET

(cd backend && go build -o "$work/api" ./cmd/api)
export E2E_API_BIN="$work/api" E2E_API_LOG="$work/api.log"
"$work/api" migrate up
"$work/api" reference sync
"$work/api" dev users
# With an object store (S3_*), large uploads are tested too (upload.pw.ts).
if [ -n "${S3_ENDPOINT:-}" ]; then "$work/api" storage init; export E2E_S3=1; fi

# The public forms ask Cloudflare. Its documented test keys always pass, but
# the check itself needs the network: without it that test is skipped.
export TURNSTILE_SECRET=1x0000000000000000000000000000000AA
# The site takes the public half from GET /config, as on staging.
export TURNSTILE_SITEKEY=1x00000000000000000000AA
if curl -fsS -m 10 -d "secret=$TURNSTILE_SECRET&response=XXXX.DUMMY.TOKEN.XXXX" https://challenges.cloudflare.com/turnstile/v0/siteverify 2>/dev/null | grep -q '"success": *true'; then
	export E2E_FORMS=1
else
	echo "e2e-cms: Cloudflare is not reachable, the test of the public form is skipped"
fi

# NAME EMAIL: another user for each run, because one user cannot sign in
# twice within the same 30-second TOTP step.
run() {
	"$work/api" serve >"$work/api.log" 2>&1 &
	pid=$!
	for i in $(seq 60); do
		curl -fsS "http://$API_ADDR/api/v1/health" >/dev/null 2>&1 && break
		[ "$i" -lt 60 ] || { echo "e2e-cms: the server did not start"; tail -n 50 "$work/api.log"; exit 1; }
		sleep 1
	done
	(cd frontend && E2E_RUN="$1" E2E_EMAIL="$2" npx playwright test -c playwright.cms.config.ts) || { grep -v 'msg=request' "$work/api.log" | tail -n 30; exit 1; }
	kill "$pid"; wait "$pid" 2>/dev/null || true; pid=""
}
run bos demo-admin@goyce.local
"$work/api" seed
run numune demo-science@goyce.local
