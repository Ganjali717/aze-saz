#!/bin/sh
# Rebuilds and restarts the API whenever a Go source file changes.
# Change detection polls file metadata, so it also works on Docker bind mounts
# from macOS/Windows hosts where inotify events never arrive.
set -eu

cd "$(dirname "$0")/../backend"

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
		"$BIN" &
		pid=$!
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
