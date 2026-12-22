#!/usr/bin/env bash
# Merges a PR (merge commit) only when it is green (EM 2026-12-22):
#   1. every latest GitHub check of the head commit is success or skipped;
#      if GitHub did not start the jobs because the free minutes ran out,
#      the PR gets the note «GitHub CI недоступен: лимит» and step 2 decides;
#   2. a PR that changes code (anything outside docs/ and *.md) has a
#      ci-full summary with status=pass for its head commit (a comment
#      written by scripts/ci-full.sh --comment).
#   bash scripts/merge-green.sh PR
set -euo pipefail
pr="$1"
repo="$(gh repo view --json nameWithOwner --jq .nameWithOwner 2>/dev/null || echo Ganjali717/aze-saz)"
sha="$(gh api "repos/$repo/pulls/$pr" --jq .head.sha)"

code="$(gh api --paginate "repos/$repo/pulls/$pr/files" --jq '.[].filename' | grep -vE '^docs/|\.md$' || true)"

checks="$(gh api "repos/$repo/commits/$sha/check-runs?filter=latest&per_page=100" --jq '.check_runs[] | "\(.id) \(.status) \(.conclusion) \(.name)"')"
bad="$(printf '%s\n' "$checks" | awk 'NF && !($2 == "completed" && ($3 == "success" || $3 == "skipped" || $3 == "neutral"))')"
unavailable=false
if [ -n "$bad" ]; then
	# Jobs GitHub refused to start (billing / spending limit) have no steps
	# and an annotation saying so; anything else is a real failure.
	while read -r id _ _ name; do
		[ -n "$id" ] || continue
		if gh api "repos/$repo/check-runs/$id/annotations" --jq '.[].message' | grep -qiE 'spending limit|payments have failed'; then
			unavailable=true
		else
			echo "not merging #$pr: check '$name' is not green"; exit 1
		fi
	done <<< "$bad"
fi

comments="$(gh api --paginate "repos/$repo/issues/$pr/comments" --jq '.[].body')"
if $unavailable; then
	printf '%s' "$comments" | grep -q 'GitHub CI недоступен: лимит' || \
		gh api -X POST "repos/$repo/issues/$pr/comments" -f body="GitHub CI недоступен: лимит (GitHub не запустил джобы: free minutes / spending limit). Мерж по ci-full из песочницы; лёгкий CI догоняется на main после обнуления минут." > /dev/null
fi

if [ -n "$code" ]; then
	printf '%s' "$comments" | grep -q "<!-- ci-full sha=$sha status=pass -->" || {
		echo "not merging #$pr: no ci-full pass for $sha (bash scripts/ci-full.sh --comment $pr)"; exit 1; }
fi

gh api -X PUT "repos/$repo/pulls/$pr/merge" -f merge_method=merge -f sha="$sha" --jq .sha
