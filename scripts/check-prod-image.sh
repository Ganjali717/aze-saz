#!/bin/sh
# Checks a production image without running a shell in it (the api image
# is distroless): files come from `docker export`.
#   sh scripts/check-prod-image.sh IMAGE api|worker
# Both: no Node (node, npm, node_modules), not root, /usr/local/bin/api is an
# ELF for the image's architecture, no research data. api: the site in
# /app/web and no ffmpeg; worker: ffmpeg and pdftoppm.
set -eu
img="$1"; kind="$2"
cid=""; tmp="$(mktemp -d)"; trap 'docker rm -f "$cid" > /dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
docker image inspect "$img" > /dev/null
cid="$(docker create "$img")"
docker export "$cid" | tar -t > "$tmp/files"
fail() { echo "$img: $*"; exit 1; }
if grep -qE '(^|/)(node|npm|npx)$|(^|/)node_modules/' "$tmp/files"; then
	fail "Node in the image: $(grep -E '(^|/)(node|npm|npx)$|(^|/)node_modules/' "$tmp/files" | head -3 | tr '\n' ' ')"
fi
grep -q '^app/research/' "$tmp/files" && fail "research data inside"
grep -qx 'usr/local/bin/api' "$tmp/files" || fail "no /usr/local/bin/api"
user="$(docker image inspect --format '{{.Config.User}}' "$img")"
case "$user" in "" | root | 0 | 0:*) fail "runs as root (User=$user)" ;; esac
# ELF e_machine at offset 18: 0x3e x86-64, 0xb7 aarch64.
docker cp "$cid:/usr/local/bin/api" "$tmp/api"
machine="$(od -An -tx1 -j18 -N1 "$tmp/api" | tr -d ' ')"
arch="$(docker image inspect --format '{{.Architecture}}' "$img")"
case "$arch/$machine" in amd64/3e | arm64/b7) ;; *) fail "binary e_machine 0x$machine for $arch" ;; esac
case "$kind" in
api)
	grep -qx 'app/web/index.html' "$tmp/files" || fail "no site in /app/web"
	grep -qE '(^|/)ffmpeg$' "$tmp/files" && fail "ffmpeg in the api image"
	grep -qE '^(bin|usr/bin)/(sh|bash|dash)$' "$tmp/files" && fail "a shell in the api image"
	;;
worker) grep -qE '^usr/bin/ffmpeg$' "$tmp/files" || fail "no ffmpeg"
	grep -qE '^usr/bin/pdftoppm$' "$tmp/files" || fail "no pdftoppm" ;;
*) fail "kind must be api or worker" ;;
esac
size="$(docker image inspect --format '{{.Size}}' "$img")"
echo "$img ($kind, $arch, user $user, $((size / 1048576)) MiB): ok"
