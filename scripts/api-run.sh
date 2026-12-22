#!/bin/sh
# Starts the API of `docker compose up` (M4.1): migrate up → seed → import
# (research packages as drafts) → storage init → serve. Every step is
# idempotent. Demo media is queued once per database in the background; the
# API's single media worker transcodes it, one job at a time.
set -eu

if [ -n "${DB_HOST:-}" ] && [ -n "${DB_APP_PASSWORD:-}" ] && [ -n "${DB_MIGRATOR_PASSWORD:-}" ]; then
	db="${DB_NAME:-goyce}"
	export DATABASE_URL="${DATABASE_URL:-postgres://goyce_app:${DB_APP_PASSWORD}@${DB_HOST}:5432/${db}?sslmode=disable}"
	export MIGRATE_DATABASE_URL="${MIGRATE_DATABASE_URL:-postgres://goyce_migrator:${DB_MIGRATOR_PASSWORD}@${DB_HOST}:5432/${db}?sslmode=disable}"
fi
mkdir -p "${MEDIA_DIR:-/tmp/goyce-media}" "${QUARANTINE_DIR:-/tmp/goyce-quarantine}"

# `api-run.sh worker`: the media worker container (compose service
# media-worker); the API container has already migrated the database.
if [ "${1:-}" = "worker" ]; then
	exec api media worker
fi

if [ -n "${MIGRATE_DATABASE_URL:-}" ]; then api migrate up; fi
if [ -n "${DATABASE_URL:-}" ]; then
	api seed
	api import /app/research/wiki-goyce-ashiqs/data /app/research/goyce-elmi-irs/data
fi
if [ -n "${S3_ENDPOINT:-}" ]; then api storage init; fi
if [ -n "${S3_ENDPOINT:-}" ] && [ -n "${DATABASE_URL:-}" ]; then
	( sleep 5; api media demo || echo "api-run: demo media not queued" ) &
fi
exec api serve
