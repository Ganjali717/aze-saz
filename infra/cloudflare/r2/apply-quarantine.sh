#!/bin/bash
# R2 settings of the quarantine buckets for chunked uploads (C5, EM 23.12):
# the browser PUTs 50 MB parts straight to R2 by presigned URLs (S3 multipart),
# past Cloudflare's 100 MB request limit.
#   1. lifecycle: AbortIncompleteMultipartUpload after 1 day (abandoned uploads)
#   2. CORS: quarantine-cors.json — PUT from the two site origins, content-type /
#      content-md5, ETag exposed (CompleteMultipartUpload needs it), MaxAge 3600.
#      Replaces the bucket's CORS — nothing else is allowed.
# Run by Ganjali on his computer (wrangler login, or CLOUDFLARE_API_TOKEN with
# «Workers R2 Storage: Edit» on this account only). No tokens in chat or git.
#   infra/cloudflare/r2/apply-quarantine.sh [--dry-run] <bucket>...
# Buckets: the quarantine buckets of the Developer's C5 PR (goyce-* only).
set -euo pipefail
cd "$(dirname "$0")"
DRY=0; [[ "${1:-}" == --dry-run ]] && { DRY=1; shift; }
(( $# )) || { echo "usage: $0 [--dry-run] <goyce-…-bucket>..." >&2; exit 2; }
WRANGLER=(npx --prefix ../worker wrangler)
run() { if (( DRY )); then printf 'DRY: %s\n' "$*"; else "$@"; fi; }
for b in "$@"; do
  [[ "$b" =~ ^goyce-[a-z0-9-]+$ ]] || { echo "refusing bucket '$b': only goyce-* buckets" >&2; exit 2; }
done
for b in "$@"; do
  echo "== $b"
  # Idempotent: an existing rule with this name is replaced.
  if ! (( DRY )) && grep -q 'abort-multipart-1d' <<<"$("${WRANGLER[@]}" r2 bucket lifecycle list "$b" 2>/dev/null || true)"; then
    "${WRANGLER[@]}" r2 bucket lifecycle remove "$b" --name abort-multipart-1d --force >/dev/null || true
  fi
  run "${WRANGLER[@]}" r2 bucket lifecycle add "$b" abort-multipart-1d --abort-multipart-days 1 --force
  run "${WRANGLER[@]}" r2 bucket cors set "$b" --file quarantine-cors.json --force
  if ! (( DRY )); then
    "${WRANGLER[@]}" r2 bucket lifecycle list "$b"
    "${WRANGLER[@]}" r2 bucket cors list "$b"
  fi
done
