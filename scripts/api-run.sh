#!/bin/sh
# Starts the API of `docker compose up` (M4.1): migrate up → seed → import
# (research packages as drafts) → storage init → serve. Every step is
# idempotent. Demo media and transcoding belong to the media-worker
# container (`api-run.sh worker`).
set -eu

# The api binary builds DATABASE_URL / MIGRATE_DATABASE_URL from DB_HOST
# and the role passwords itself (internal/config), so `docker compose exec
# api api …` works too. Here we only decide which steps have a database.
app_db=""; mig_db=""
if [ -n "${DATABASE_URL:-}" ] || { [ -n "${DB_HOST:-}" ] && [ -n "${DB_APP_PASSWORD:-}" ]; }; then app_db=1; fi
if [ -n "${MIGRATE_DATABASE_URL:-}" ] || { [ -n "${DB_HOST:-}" ] && [ -n "${DB_MIGRATOR_PASSWORD:-}" ]; }; then mig_db=1; fi
mkdir -p "${MEDIA_DIR:-/tmp/goyce-media}" "${QUARANTINE_DIR:-/tmp/goyce-quarantine}"

# `api-run.sh worker`: the media worker container (compose service
# media-worker); the API container has already migrated the database.
# Demo media is queued (and its files written) here, not in the API. The
# Go worker runs only while there is work and exits when the queue is
# empty, so the idle container holds nothing but this shell (EM M4.1).
if [ "${1:-}" = "worker" ]; then
	trap 'exit 0' TERM INT
	if [ -n "${S3_ENDPOINT:-}" ] && [ -n "$app_db" ] && [ "${APP_ENV:-development}" != production ]; then
		api media demo || echo "api-run: demo media not queued"
	fi
	while :; do
		api media worker --drain || sleep 30
		sleep 10
	done
fi

if [ -n "$mig_db" ]; then api migrate up; fi
# System reference lists (genres, media types…): every environment, insert-only.
if [ -n "$app_db" ]; then api reference sync; fi
# Sample seed and research drafts belong to the local stack only; the
# production image (docker/prod.Dockerfile) has no research data.
if [ -n "$app_db" ] && [ "${APP_ENV:-development}" != production ]; then
	# Synthetic «Nümunə» items: development only (staging shows real data).
	if [ "${APP_ENV:-development}" = development ]; then api seed; fi
	# Local test users demo-*@goyce.local, one per role (development only;
	# password and TOTP secret from .env, see MORNING.md «Тестовый вход»).
	if [ "${APP_ENV:-development}" = development ] && [ -n "${DEV_DEMO_PASSWORD:-}" ]; then
		api dev users || echo "api-run: test users not created"
	fi
	if [ -d /app/research/wiki-goyce-ashiqs/data ]; then
		api import /app/research/wiki-goyce-ashiqs/data /app/research/goyce-elmi-irs/data
	fi
fi
if [ -n "${S3_ENDPOINT:-}" ]; then api storage init; fi
exec api serve
