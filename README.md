# goyce-portal

Göyçə Aşıq Məktəbi — rəqəmsal mədəni irs portalı (işçi ad).

- Rollar və iş qaydası: `AGENTS.md`
- Arxitektura: `docs/ARCHITECTURE.md`
- Təhlükəsizlik: `docs/SECURITY.md`
- API inventarı: `docs/api/ENDPOINTS.md`
- Qərarlar: `docs/adr/`
- Təsdiqlənmiş maket: `docs/design/prototype-v2.html`
- Texniki tapşırıq: `docs/spec/TZ-v1.0.docx`
- Agent tapşırıqları: `docs/agents/`

Stack: Go + React (TypeScript, Vite). DB: seçilməyib (ADR-0002).

## Quick start

Requires Docker only:

```sh
make up        # or: docker compose up -d
```

- Site: http://localhost:8080 — the production path: the API serves the built
  `frontend/dist` (service `site` builds it on every `up`) with a per-route
  `<title>`, description, Open Graph and preloads (`WEB_DIR`).
- API: http://localhost:8080/api/v1/health

For frontend work with hot reload: `make dev` (`docker compose --profile dev up`)
adds Vite on http://localhost:5173, proxying the API.

The first start creates `.env` with random dev database passwords and installs
npm packages into a Docker volume, so it takes a minute. The API starts with
`migrate up` → `seed` → `import` → serve against the dev PostgreSQL 18 (roles
`goyce_migrator` / `goyce_app`, ADR-0002); every step is idempotent.
`import` loads the research packages (`research/*/data`) as drafts; development
and staging show drafts with the «Yoxlanılır» badge, production never does.
Go code is rebuilt and restarted on save; with the `dev` profile the frontend
uses Vite HMR (the built site on :8080 changes only on the next `up`). File
watching polls, so it also works on macOS and Windows bind mounts.

Stop with `Ctrl+C` or `make down`.

### Demo on Windows

Needs Git and Docker Desktop (running). In PowerShell:

```powershell
git clone https://github.com/Ganjali717/goyche-ashig.git
cd goyche-ashig
powershell -ExecutionPolicy Bypass -File scripts\dev-env.ps1
docker compose up -d
```

Open http://localhost:8080. The first start takes 5–10 minutes (images,
modules, the site build, migrate → seed → import); demo media is processed
in the background for about 10 more minutes (`docker compose logs -f api`,
lines `media processed`). If `dev-env.ps1` fails, run `sh scripts/dev-env.sh`
in Git Bash instead. Stop with `docker compose down`; `down -v` also deletes
the database and media volumes.

### CMS: the first editor

Editors are created only from the terminal; there are no default accounts:

```sh
docker compose exec api api user create --email you@example.az --role super_admin
```

Two-factor is set up in the browser at the first sign-in (`/cms/login`); no secret is printed in the terminal.

Local test sign-in (development only): `docker compose up` creates `demo-admin@goyce.local`, `demo-science@…`, `demo-content@…` and `demo-media@…`. The password is the `DEV_DEMO_PASSWORD` line of `.env`; the current TOTP code comes from `docker compose exec api api dev totp --email demo-admin@goyce.local`. See docs/MORNING.md «Тестовый вход».


Type the password twice (hidden, 12+ characters). The command shows the TOTP
setup key once: add it to Google Authenticator or Aegis ("Enter a setup key"),
then sign in at http://localhost:8080/cms/login with e-mail, password and the
6-digit code. See `docs/MORNING.md` for the full walkthrough.

### Without Docker

Needs Go 1.26+ and Node 22 (`nvm use` reads `.nvmrc`):

```sh
make dev-local
```

Without `DATABASE_URL` the API serves the sample data from memory. To use the
dev Postgres from Docker instead: `docker compose --profile db up -d postgres-port` (127.0.0.1:${PG_HOST_PORT:-15432}), then
`make migrate seed import` and export the two DSNs from `.env.example`.

## Make targets

| Target | What it does |
|---|---|
| `make dev` | api + web in Docker |
| `make dev-local` | api + web natively |
| `make test` | `go test -race ./...`, `tsc -b` and vitest |
| `make test-pg` | PostgreSQL adapter tests against a throwaway `goyce_test` database |
| `make migrate` / `make seed` | migrations / sample data into the dev Postgres |
| `make import` | research packages into the dev Postgres as drafts (`api import DIR…`; development and staging only) |
| `make sqlc` | regenerate the adapter queries (sqlc 1.31.1, checked in CI with `sqlc diff`) |
| `make lint` | `gofmt -l`, `go vet`, `eslint`, `tsc -b` |
| `make build` | `bin/api` (version and commit via `-ldflags`) and `frontend/dist` |

## Configuration

The API reads environment variables; see `.env.example`. For Docker, copy it to
`.env` (git-ignored). `BASE_URL` is the only place the backend knows the
domain; the frontend keeps the brand name and site URL in
`frontend/src/config/brand.ts`.

## Layout

```
backend/    Go API (cmd/api, internal/…)
frontend/   React SPA (Vite, TypeScript)
assets/     shared static files (saz.webp), imported as @assets/…
scripts/    dev runners used by make and docker compose
infra/      production stack and server scripts (Infra)
docs/       architecture, security, ADRs, API contract, agent briefs, spec, prototype
```

Full layout and ownership: `docs/ARCHITECTURE.md` §3 and `AGENTS.md`.
