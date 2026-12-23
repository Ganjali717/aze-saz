#!/bin/sh
# Imports the research packages and the media manifest into an EMPTY
# database, serves the built site (frontend/dist) from it and runs
# frontend/e2e-import. Needs MIGRATE_DATABASE_URL, DATABASE_URL (throwaway
# database!), psql, Go and an installed Playwright Chromium.
#   sh scripts/e2e-import.sh
set -eu
cd "$(dirname "$0")/.."
: "${MIGRATE_DATABASE_URL:?}" "${DATABASE_URL:?}"
work="$(mktemp -d)"
pid=""
trap '[ -z "$pid" ] || kill "$pid" 2>/dev/null || true; rm -rf "$work"' EXIT
export APP_ENV=development MEDIA_DIR="$work/media" API_ADDR=127.0.0.1:4174 WEB_DIR="$PWD/frontend/dist"

(cd backend && go build -o "$work/api" ./cmd/api)
"$work/api" migrate up
"$work/api" reference sync
# Twice: the second run must change nothing.
for _ in 1 2; do "$work/api" import research/wiki-goyce-ashiqs/data research/goyce-elmi-irs/data; done
# oEmbed may answer 401/403 to a CI address; such cards are hidden on the
# site. This test is about import and pages, not about YouTube's mood today.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -qc "UPDATE media_assets SET youtube = youtube - 'unavailable' WHERE youtube IS NOT NULL"

"$work/api" serve >"$work/api.log" 2>&1 &
pid=$!
for i in $(seq 60); do
	curl -fsS "http://$API_ADDR/api/v1/health" >/dev/null 2>&1 && break
	[ "$i" -lt 60 ] || { echo "e2e-import: the server did not start"; tail -n 50 "$work/api.log"; exit 1; }
	sleep 1
done
cd frontend
npx playwright test -c playwright.import.config.ts || { tail -n 30 "$work/api.log"; exit 1; }
