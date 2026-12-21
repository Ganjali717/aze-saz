#!/bin/sh
# Runs once, when the dev Postgres volume is first initialised (docker-entrypoint-initdb.d).
# Creates the portal database and the two roles from ADR-0002:
#   goyce_migrator — owns the schema, runs DDL (migrations)
#   goyce_app      — DML only, gets privileges through default privileges
# Passwords come from the environment; extensions (pg_trgm, citext) are created
# by migrations, which the owner may do because both are trusted extensions.
set -eu

: "${DB_NAME:?}" "${DB_MIGRATOR_PASSWORD:?}" "${DB_APP_PASSWORD:?}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
	-v db="$DB_NAME" -v migrator_pw="$DB_MIGRATOR_PASSWORD" -v app_pw="$DB_APP_PASSWORD" <<'SQL'
SELECT format('CREATE ROLE goyce_migrator LOGIN PASSWORD %L', :'migrator_pw') \gexec
SELECT format('CREATE ROLE goyce_app LOGIN PASSWORD %L', :'app_pw') \gexec
CREATE DATABASE :"db" OWNER goyce_migrator;
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db" TO goyce_migrator, goyce_app;
SQL

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$DB_NAME" <<'SQL'
ALTER SCHEMA public OWNER TO goyce_migrator;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO goyce_app;
ALTER DEFAULT PRIVILEGES FOR ROLE goyce_migrator IN SCHEMA public
	GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO goyce_app;
ALTER DEFAULT PRIVILEGES FOR ROLE goyce_migrator IN SCHEMA public
	GRANT USAGE, SELECT ON SEQUENCES TO goyce_app;
SQL
