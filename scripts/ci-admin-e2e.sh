#!/bin/sh
# CI (EM): on the running `docker compose up` stack, the first admin is
# created exactly as MORNING.md says: `docker compose exec api api user …`.
# The password is random, generated here, and never printed.
set -eu
email="ci-admin-$(date +%s)@example.invalid"
pw="$(head -c 24 /dev/urandom | base64 | tr -d '/+=\n')"
out="$(printf '%s\n%s\n' "$pw" "$pw" | docker compose exec -T api api user create --email "$email" --role super_admin)"
# The authenticator is set up in the browser; no secret in the terminal.
printf '%s\n' "$out" | grep -q '/cms/login' || { echo "user create: does not say where to go"; exit 1; }
if printf '%s\n' "$out" | grep -qE 'otpauth|[A-Z2-7]{16}'; then echo "user create printed a secret"; exit 1; fi
docker compose exec -T api api user list | grep -q "$email" || { echo "user list: $email missing"; exit 1; }
if printf '%s\n%s\n' "$pw" "$pw" | docker compose exec -T api api user create --email "$email" --role super_admin > /dev/null 2>&1; then
	echo "user create: duplicate e-mail accepted"; exit 1
fi
# Local test users (development): one per role, real 6-digit codes on
# demand, no password in the output.
for u in demo-admin demo-science demo-content demo-media; do
	docker compose exec -T api api user list | grep -q "$u@goyce.local" || { echo "test user $u missing"; exit 1; }
done
docker compose exec -T api api dev totp --email demo-admin@goyce.local | grep -qE '^[0-9]{6} ' || { echo "dev totp: no code"; exit 1; }
if docker compose exec -T api api dev totp --email "$email" > /dev/null 2>&1; then echo "dev totp gave a code for a real account"; exit 1; fi
docker compose exec -T api api dev creds | grep -q DEV_DEMO_PASSWORD || { echo "dev creds: no hint"; exit 1; }
# The site listens on this computer only (127.0.0.1:8080).
docker compose port api 8080 | grep -q '^127\.0\.0\.1:8080$' || { echo "api is not bound to 127.0.0.1"; docker compose port api 8080; exit 1; }
echo "admin e2e: ok"
