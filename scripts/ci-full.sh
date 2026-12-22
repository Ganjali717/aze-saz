#!/usr/bin/env bash
# Local equivalent of the heavy CI (`full` label / daily run): useful before
# pushing, e.g. after a change to the compose stack. Not a merge gate — merges
# need green GitHub CI (scripts/merge-green.sh). Run from the repository root
# on a machine with Docker, Go, Node and a Playwright Chromium:
#
#   bash scripts/ci-full.sh [--comment PR] [--skip stage,...]
#
# Stages: lf, go, web, e2e, lighthouse, stack (compose-admin, memory + k6),
# image. Writes $OUT/summary.md; with --comment posts it to the PR.
# Environment: PW_CHROMIUM (Chromium binary), COMPOSE_FILE (extra compose
# files, e.g. a CA override behind a proxy), PROD_BUILD_ARGS (extra
# `docker build` arguments for the image stage).
set -uo pipefail

cd "$(dirname "$0")/.."
ROOT="$PWD"
OUT="${OUT:-/tmp/ci-full}"
PR=""
SKIP=""
while [ $# -gt 0 ]; do
	case "$1" in
	--comment) PR="$2"; shift 2 ;;
	--skip) SKIP=",$2,"; shift 2 ;;
	*) echo "unknown argument $1"; exit 2 ;;
	esac
done
rm -rf "$OUT"; mkdir -p "$OUT"
SHA="$(git rev-parse HEAD)"
K6_IMAGE="grafana/k6:1.4.2@sha256:3656673de3f30424e8ebcfa46acd9558d83b6a43612d0f668ffeac953950c6c7"
GOBIN="$(go env GOPATH)/bin"
rows=()
failed=0

# stage NAME FUNCTION: runs it, logs to $OUT/NAME.log, records time and result.
stage() {
	local name="$1" fn="$2" t0 rc note
	if [[ "$SKIP" == *",$name,"* ]]; then rows+=("| $name | skipped | — | |"); return; fi
	t0=$(date +%s)
	echo "== $name"
	# A subshell per stage: a `cd` or a variable never leaks into the next.
	(cd "$ROOT" && "$fn") > "$OUT/$name.log" 2>&1
	rc=$?
	note="$(cat "$OUT/$name.note" 2>/dev/null || true)"
	if [ $rc -eq 0 ]; then rows+=("| $name | pass | $(( $(date +%s) - t0 ))s | $note |")
	else rows+=("| $name | **fail** | $(( $(date +%s) - t0 ))s | $note (see $OUT/$name.log) |"); failed=1; tail -n 30 "$OUT/$name.log"; fi
}

lf() {
	local bad
	bad="$(git ls-files '*.sh' 'Dockerfile*' '*.Dockerfile' | xargs grep -l "$(printf '\r')" || true)"
	[ -z "$bad" ] || { echo "CRLF in: $bad"; return 1; }
	[ -f .env ] || sh scripts/dev-env.sh
	docker compose --profile dev --profile db --profile scan config -q
}

go_checks() {
	(cd backend && test -z "$(gofmt -l .)" && go vet ./... && go test -race -count=1 $(go list ./... | grep -v /internal/store/postgres)) || return 1
	sh scripts/test-pg.sh || return 1
	"$GOBIN/gitleaks" git --redact --no-banner --exit-code 1 . || return 1
	(cd backend && "$GOBIN/govulncheck" ./... && "$GOBIN/gosec" -quiet -severity high -confidence medium -exclude-generated ./...)
}

web() {
	cd frontend || return 1
	npm ci --no-audit --no-fund || return 1
	npm audit --audit-level=high || return 1
	npx tsc -b && npx eslint . --max-warnings=0 && npx vitest run || return 1
	npm run fonts && git diff --exit-code -- src/styles/fonts.css || return 1
	python3 -m venv "$OUT/glyphs" && "$OUT/glyphs/bin/pip" install --quiet --require-hashes -r scripts/glyphs-requirements.txt || return 1
	"$OUT/glyphs/bin/python" -I scripts/check-glyphs.py && "$OUT/glyphs/bin/python" -I scripts/subset-fonts.py && git diff --exit-code -- src/assets/fonts || return 1
	npx vite build --emptyOutDir && node scripts/check-bundle.mjs
}

API_PID=""
serve_dist() {
	[ -n "$API_PID" ] && kill -0 "$API_PID" 2>/dev/null && return 0
	(cd backend && go build -o "$OUT/api" ./cmd/api) || return 1
	APP_ENV=development API_ADDR=127.0.0.1:4173 MEDIA_DIR="$OUT/media" WEB_DIR="$ROOT/frontend/dist" "$OUT/api" serve > "$OUT/api-serve.log" 2>&1 &
	API_PID=$!
	for _ in $(seq 60); do curl -fsS http://127.0.0.1:4173/api/v1/health > /dev/null && return 0; sleep 1; done
	return 1
}

e2e() {
	curl -fsS http://127.0.0.1:4173/api/v1/health > /dev/null || return 1
	cd frontend || return 1
	CI=true E2E_WIDTHS=all npx playwright test --reporter=line 2>&1 | tee "$OUT/pw.txt"
	local rc=${PIPESTATUS[0]}
	grep -oE '[0-9]+ (passed|failed|flaky|skipped)' "$OUT/pw.txt" | paste -sd' ' > "$OUT/e2e.note"
	return "$rc"
}

lighthouse() {
	curl -fsS http://127.0.0.1:4173/api/v1/health > /dev/null || return 1
	cd frontend || return 1
	CHROME_PATH="${PW_CHROMIUM:-$(node -p "require('playwright-core').chromium.executablePath()")}" npx lhci autorun
	local rc=$?
	python3 - > "$OUT/lighthouse.note" <<'EOF'
import glob, json
scores = {}
for f in glob.glob('.lighthouseci/lhr-*.json'):
    d = json.load(open(f))
    for k, c in d['categories'].items():
        scores.setdefault(k, []).append(c['score'] or 0)
print(' '.join(f"{k} {round(min(v) * 100)}" for k, v in sorted(scores.items())))
EOF
	return $rc
}

stack() {
	local q='SELECT count(*) FROM media_jobs WHERE status IN ('"'queued','processing'"')'
	[ -f .env ] || sh scripts/dev-env.sh
	docker compose down -v --remove-orphans > /dev/null 2>&1
	docker compose up -d --build --wait || return 1
	sh scripts/ci-admin-e2e.sh || return 1
	for _ in $(seq 90); do docker compose logs media-worker 2>&1 | grep -qE "demo media (not )?queued" && break; sleep 10; done
	for _ in $(seq 180); do
		[ "$(docker compose exec -T postgres psql -U postgres -d goyce -Atc "$q" 2>/dev/null)" = 0 ] && sleep 20 && [ "$(docker compose exec -T postgres psql -U postgres -d goyce -Atc "$q")" = 0 ] && break
		sleep 10
	done
	docker run --rm --network host -v "$ROOT/scripts/k6:/k6:ro" -e VUS=20 -e DURATION=1m -e P95=5000 "$K6_IMAGE" run --quiet /k6/load.js || return 1
	sleep 30
	python3 scripts/memcheck.py idle > "$OUT/idle.json" || return 1
	python3 scripts/memcheck.py watch 620 > "$OUT/peak.json" 2>&1 &
	local w=$!
	docker run --rm --network host -v "$ROOT/scripts/k6:/k6:ro" -e VUS=20 -e DURATION=10m -e P95=5000 "$K6_IMAGE" run --quiet /k6/load.js || return 1
	wait "$w" || return 1
	sleep 60
	python3 scripts/memcheck.py after "$(cat "$OUT/idle.json")" > "$OUT/after.json" || return 1
	docker run --rm --network host -v "$ROOT/scripts/k6:/k6:ro" -e VUS=200 -e DURATION=1m -e P95=3000 "$K6_IMAGE" run --quiet /k6/load.js || return 1
	echo "admin ok; MiB idle $(tail -n1 "$OUT/idle.json"); peak $(tail -n1 "$OUT/peak.json"); after $(tail -n1 "$OUT/after.json")" > "$OUT/stack.note"
	docker compose down -v > /dev/null 2>&1
}

image() {
	local t
	for t in api worker; do
		# shellcheck disable=SC2086
		docker build -f docker/prod.Dockerfile --target "$t" ${PROD_BUILD_ARGS:-} -t "goyce-$t:ci-full" . || return 1
		sh scripts/check-prod-image.sh "goyce-$t:ci-full" "$t" || return 1
	done
	echo "api $(docker image ls goyce-api:ci-full --format '{{.Size}}'), worker $(docker image ls goyce-worker:ci-full --format '{{.Size}}')" > "$OUT/image.note"
}

stage lf lf
stage go go_checks
stage web web
serve_dist > "$OUT/serve.log" 2>&1 || echo "API serving dist did not start (see $OUT/api-serve.log)"
stage e2e e2e
stage lighthouse lighthouse
[ -n "$API_PID" ] && kill "$API_PID" 2>/dev/null
stage stack stack
stage image image

status=pass; [ $failed -eq 0 ] || status=fail
# A run with skipped stages is reported as partial.
if [ "$status" = pass ] && [ -n "$SKIP" ]; then status=partial; fi
{
	echo "<!-- ci-full sha=$SHA status=$status -->"
	echo "### ci-full: $status"
	echo
	echo "Commit \`${SHA:0:12}\`, sandbox, $(date -u +%Y-%m-%dT%H:%MZ)."
	echo
	echo "| stage | result | time | numbers |"
	echo "|---|---|---|---|"
	printf '%s\n' "${rows[@]}"
} > "$OUT/summary.md"
cat "$OUT/summary.md"
if [ -n "$PR" ]; then
	python3 -c 'import json,sys;print(json.dumps({"body":open(sys.argv[1]).read()}))' "$OUT/summary.md" > "$OUT/comment.json"
	gh api -X POST "repos/{owner}/{repo}/issues/$PR/comments" --input "$OUT/comment.json" --jq .html_url
fi
[ "$status" = pass ]
