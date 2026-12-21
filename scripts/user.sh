#!/bin/sh
# Manages CMS editors inside the dev stack, e.g. the first admin:
#   docker compose exec api sh scripts/user.sh create --email you@example.az --role super_admin
# The password is typed twice without echo; the TOTP setup key is shown once.
set -eu
cd "$(dirname "$0")/../backend"
if [ -n "${DB_HOST:-}" ] && [ -n "${DB_APP_PASSWORD:-}" ]; then
	export DATABASE_URL="${DATABASE_URL:-postgres://goyce_app:${DB_APP_PASSWORD}@${DB_HOST}:5432/${DB_NAME:-goyce}?sslmode=disable}"
fi
exec go run ./cmd/api user "$@"
