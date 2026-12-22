#!/bin/sh
# Runs the PostgreSQL adapter tests against the dev Postgres (docker compose).
# Creates the throwaway database goyce_test owned by goyce_migrator on first
# use; the tests rebuild its schema every run. DSNs never reach the output.
set -eu

cd "$(dirname "$0")/.."
[ -f .env ] || { echo "test-pg: no .env, run make dev once"; exit 1; }
set -a; . ./.env; set +a

docker compose --profile db up -d --wait postgres postgres-port >/dev/null
port="${PG_HOST_PORT:-15432}"
exists="$(docker compose exec -T postgres psql -U postgres -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname = 'goyce_test'")"
if [ "$exists" != "1" ]; then
	docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U postgres -d postgres -q \
		-c "CREATE DATABASE goyce_test OWNER goyce_migrator" -c "GRANT CONNECT ON DATABASE goyce_test TO goyce_app"
	docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U postgres -d goyce_test -q <<'SQL'
ALTER SCHEMA public OWNER TO goyce_migrator;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO goyce_app;
ALTER DEFAULT PRIVILEGES FOR ROLE goyce_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO goyce_app;
ALTER DEFAULT PRIVILEGES FOR ROLE goyce_migrator IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO goyce_app;
SQL
fi

export TEST_DATABASE_URL="postgres://goyce_migrator:${DB_MIGRATOR_PASSWORD}@127.0.0.1:${port}/goyce_test?sslmode=disable"
export TEST_APP_DATABASE_URL="postgres://goyce_app:${DB_APP_PASSWORD}@127.0.0.1:${port}/goyce_test?sslmode=disable"
cd backend
go test -race -count=1 ./internal/store/postgres/
