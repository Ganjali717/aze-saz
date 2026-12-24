#!/bin/bash
# R2 settings of the quarantine buckets for chunked uploads (C5, EM 23.12):
# the browser PUTs 50 MB parts straight to R2 by presigned URLs (S3 multipart),
# past Cloudflare's 100 MB request limit.
#   1. lifecycle: AbortIncompleteMultipartUpload after 1 day (abandoned uploads),
#      and objects expire after 7 days (whatever the worker did not promote
#      to goyce-masters is garbage)
#   2. CORS: quarantine-cors.json — PUT from the two site origins, content-type /
#      content-md5, ETag exposed (CompleteMultipartUpload needs it), MaxAge 3600.
#      Replaces the bucket's CORS — nothing else is allowed.
# Run by Ganjali on his computer (wrangler login, or CLOUDFLARE_API_TOKEN with
# «Workers R2 Storage: Edit» on this account only). No tokens in chat or git.
#   infra/cloudflare/r2/apply-quarantine.sh [--dry-run] goyce-quarantine goyce-quarantine-staging
# Only these two names are accepted: masters/public/protected never get CORS.
set -euo pipefail
cd "$(dirname "$0")"
DRY=0; [[ "${1:-}" == --dry-run ]] && { DRY=1; shift; }
(( $# )) || { echo "usage: $0 [--dry-run] goyce-quarantine [goyce-quarantine-staging]" >&2; exit 2; }
WRANGLER=(npx --prefix ../worker wrangler)
run() { if (( DRY )); then printf 'DRY: %s\n' "$*"; else "$@"; fi; }
for b in "$@"; do
  [[ "$b" =~ ^goyce-quarantine(-staging)?$ ]] || { echo "refusing bucket '$b': only goyce-quarantine and goyce-quarantine-staging" >&2; exit 2; }
done
for b in "$@"; do
  echo "== $b"
  # Idempotent: existing rules with these names are replaced.
  if ! (( DRY )); then
    rules=$("${WRANGLER[@]}" r2 bucket lifecycle list "$b" 2>/dev/null || true)
    for r in abort-multipart-1d expire-7d; do
      if grep -q "$r" <<<"$rules"; then
        "${WRANGLER[@]}" r2 bucket lifecycle remove "$b" --name "$r" --force >/dev/null || true
      fi
    done
  fi
  run "${WRANGLER[@]}" r2 bucket lifecycle add "$b" abort-multipart-1d --abort-multipart-days 1 --force
  run "${WRANGLER[@]}" r2 bucket lifecycle add "$b" expire-7d --expire-days 7 --force
  run "${WRANGLER[@]}" r2 bucket cors set "$b" --file quarantine-cors.json --force
  if ! (( DRY )); then
    "${WRANGLER[@]}" r2 bucket lifecycle list "$b"
    "${WRANGLER[@]}" r2 bucket cors list "$b"
  fi
done
