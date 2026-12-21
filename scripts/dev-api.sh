#!/bin/sh
# Rebuilds and restarts the API whenever a Go source file changes. With
# PostgreSQL configured (MIGRATE_DATABASE_URL, DATABASE_URL) every start runs
# migrate up → seed → import (research packages as drafts) → serve; every
# step is idempotent. Without them the API
# serves the sample data from memory.
# Change detection polls file metadata, so it also works on Docker bind mounts
# from macOS/Windows hosts where inotify events never arrive.
set -eu

cd "$(dirname "$0")/../backend"

# Docker dev stack: compose sets DB_HOST and .env carries the role passwords
# (hex, URL-safe). Explicit DATABASE_URL / MIGRATE_DATABASE_URL win.
if [ -n "${DB_HOST:-}" ] && [ -n "${DB_APP_PASSWORD:-}" ] && [ -n "${DB_MIGRATOR_PASSWORD:-}" ]; then
	db="${DB_NAME:-goyce}"
	export DATABASE_URL="${DATABASE_URL:-postgres://goyce_app:${DB_APP_PASSWORD}@${DB_HOST}:5432/${db}?sslmode=disable}"
	export MIGRATE_DATABASE_URL="${MIGRATE_DATABASE_URL:-postgres://goyce_migrator:${DB_MIGRATOR_PASSWORD}@${DB_HOST}:5432/${db}?sslmode=disable}"
fi

BIN="${TMPDIR:-/tmp}/goyce-api-dev"
# Dev data directory for /ready and the local FileStore.
export MEDIA_DIR="${MEDIA_DIR:-${TMPDIR:-/tmp}/goyce-media}"
mkdir -p "$MEDIA_DIR"
INTERVAL="${DEV_POLL_INTERVAL:-1}"
pid=""

snapshot() {
	find . \( -name '*.go' -o -name 'go.mod' -o -name 'go.sum' \) -type f -exec ls -l {} + 2>/dev/null | cksum
}

stop_api() {
	if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
		kill "$pid" 2>/dev/null || true
		wait "$pid" 2>/dev/null || true
	fi
	pid=""
}

start_api() {
	echo "dev-api: building"
	if go build -o "$BIN" ./cmd/api; then
		if [ -n "${MIGRATE_DATABASE_URL:-}" ] && ! "$BIN" migrate up; then
			echo "dev-api: migrate failed, waiting for changes"
			return
		fi
		if [ -n "${DATABASE_URL:-}" ] && ! "$BIN" seed; then
			echo "dev-api: seed failed, waiting for changes"
			return
		fi
		if [ -n "${DATABASE_URL:-}" ] && ! "$BIN" import ../research/wiki-goyce-ashiqs/data ../research/goyce-elmi-irs/data; then
			echo "dev-api: import failed, waiting for changes"
			return
		fi
		if [ -n "${S3_ENDPOINT:-}" ] && ! "$BIN" storage init; then
			echo "dev-api: storage init failed, waiting for changes"
			return
		fi
		"$BIN" &
		pid=$!
		# Demo media (Commons + «Nümunə» samples) once per container start, in
		# the background: the site is usable while files are processed.
		if [ -n "${S3_ENDPOINT:-}" ] && [ -n "${DATABASE_URL:-}" ] && [ ! -f /tmp/goyce-demo-media.done ]; then
			( "$BIN" media demo && touch /tmp/goyce-demo-media.done ) &
		fi
	else
		echo "dev-api: build failed, waiting for changes"
	fi
}

trap 'stop_api; exit 0' INT TERM

last="$(snapshot)"
start_api
while :; do
	sleep "$INTERVAL"
	current="$(snapshot)"
	if [ "$current" != "$last" ]; then
		last="$current"
		echo "dev-api: change detected, restarting"
		stop_api
		start_api
	fi
done
