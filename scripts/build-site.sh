#!/bin/sh
# Builds the SPA for the default `docker compose up` (production path, EM
# 2026-12-22): the API serves this dist with per-route heads (WEB_DIR).
# node_modules and dist live in named volumes; dependencies are reinstalled
# only when package-lock.json changes. Vite with HMR is the `dev` profile.
set -eu

cd "$(dirname "$0")/../frontend"

stamp=node_modules/.package-lock.cksum
want="$(cksum < package-lock.json)"
if [ ! -f "$stamp" ] || [ "$(cat "$stamp")" != "$want" ]; then
	echo "build-site: installing dependencies"
	npm ci --no-audit --no-fund
	echo "$want" > "$stamp"
fi

echo "build-site: building"
npx vite build --emptyOutDir
echo "build-site: done"
