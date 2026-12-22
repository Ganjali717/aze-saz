#!/bin/sh
# EM item 3: the production image has no Node, runs as non-root, holds the
# api binary and the built site, and the binary matches the image's arch.
# Usage: sh scripts/check-prod-image.sh IMAGE
set -eu
img="$1"
docker image inspect "$img" > /dev/null
run() { docker run --rm --entrypoint sh "$img" -c "$1"; }
if run 'command -v node || command -v npm || command -v npx || ls /usr/lib/node_modules /usr/local/lib/node_modules 2>/dev/null | head -1' | grep -q .; then
	echo "prod image: Node found"; exit 1
fi
if run 'find / -xdev \( -name node -o -name "node_modules" \) -not -path "/proc/*" 2>/dev/null | head -1' | grep -q .; then
	echo "prod image: node or node_modules on disk"; run 'find / -xdev \( -name node -o -name node_modules \) 2>/dev/null | head'; exit 1
fi
[ "$(run 'id -u')" != 0 ] || { echo "prod image: runs as root"; exit 1; }
run 'test -x /usr/local/bin/api && test -f /app/web/index.html && command -v ffmpeg >/dev/null' || { echo "prod image: api, site or ffmpeg missing"; exit 1; }
run '! test -d /app/research' || { echo "prod image: research data inside"; exit 1; }
want="$(docker image inspect --format '{{.Architecture}}' "$img")"
got="$(docker run --rm --entrypoint uname "$img" -m)"
case "$want/$got" in amd64/x86_64|arm64/aarch64) ;; *) echo "prod image: arch $want, binary runs as $got"; exit 1 ;; esac
echo "prod image $img ($want): ok"
