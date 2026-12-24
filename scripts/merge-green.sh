#!/usr/bin/env bash
# Merges a PR (merge commit) only on fully green GitHub CI (EM 2026-12-22,
# public repo): every latest check run of the head commit is success,
# skipped or neutral, none is pending, and there is at least one. The merge
# is pinned to that head commit. scripts/ci-full.sh is a local tool and not a
# merge gate.
#   bash scripts/merge-green.sh PR
set -euo pipefail
pr="$1"
repo="${REPO:-Ganjali717/goyche-ashig}"
sha="$(gh api "repos/$repo/pulls/$pr" --jq .head.sha)"
checks="$(gh api "repos/$repo/commits/$sha/check-runs?filter=latest&per_page=100" --jq '.check_runs[] | "\(.status) \(.conclusion) \(.name)"')"
[ -n "$checks" ] || { echo "not merging #$pr: no checks on $sha yet"; exit 1; }
bad="$(printf '%s\n' "$checks" | awk '!($1 == "completed" && ($2 == "success" || $2 == "skipped" || $2 == "neutral"))')"
[ -z "$bad" ] || { echo "not merging #$pr:"; printf '%s\n' "$bad"; exit 1; }
gh api -X PUT "repos/$repo/pulls/$pr/merge" -f merge_method=merge -f sha="$sha" --jq .sha
