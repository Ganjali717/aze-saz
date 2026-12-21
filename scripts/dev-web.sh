#!/bin/sh
# Starts the Vite dev server inside the web container. node_modules lives in a
# named volume (host binaries would not match the container's platform), so it
# is reinstalled only when package-lock.json changes.
set -eu

cd "$(dirname "$0")/../frontend"

stamp=node_modules/.package-lock.cksum
want="$(cksum < package-lock.json)"
if [ ! -f "$stamp" ] || [ "$(cat "$stamp")" != "$want" ]; then
	echo "dev-web: installing dependencies"
	npm ci --no-audit --no-fund
	echo "$want" > "$stamp"
fi

exec npm run dev
