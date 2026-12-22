#!/bin/sh
# CI (EM): on the running `docker compose up` stack, the first admin is
# created exactly as MORNING.md says: `docker compose exec api api user …`.
# The password is random, generated here, and never printed.
set -eu
email="ci-admin-$(date +%s)@example.invalid"
pw="$(head -c 24 /dev/urandom | base64 | tr -d '/+=\n')"
out="$(printf '%s\n%s\n' "$pw" "$pw" | docker compose exec -T api api user create --email "$email" --role super_admin)"
printf '%s\n' "$out" | grep -q 'otpauth://' || { echo "user create: no otpauth link"; exit 1; }
docker compose exec -T api api user list | grep -q "$email" || { echo "user list: $email missing"; exit 1; }
if printf '%s\n%s\n' "$pw" "$pw" | docker compose exec -T api api user create --email "$email" --role super_admin > /dev/null 2>&1; then
	echo "user create: duplicate e-mail accepted"; exit 1
fi
# The site listens on this computer only (127.0.0.1:8080).
docker compose port api 8080 | grep -q '^127\.0\.0\.1:8080$' || { echo "api is not bound to 127.0.0.1"; docker compose port api 8080; exit 1; }
echo "admin e2e: ok"
