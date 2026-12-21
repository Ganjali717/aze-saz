# goyce-portal

Göyçə Aşıq Məktəbi — rəqəmsal mədəni irs portalı (işçi ad).

- Arxitektura: `docs/ARCHITECTURE.md`
- Qərarlar: `docs/adr/`
- Təsdiqlənmiş maket: `docs/design/prototype-v2.html`
- Texniki tapşırıq: `docs/TZ-v1.0.docx`
- Developer üçün tapşırıq: `DEVELOPER_PROMPT.md`

Stack: Go + React (TypeScript, Vite). DB: seçilməyib (ADR-0002).

## Quick start

Requires Docker only:

```sh
make dev
```

- SPA: http://localhost:5173
- API: http://localhost:5173/api/v1/health (proxied by Vite) or http://localhost:8080/api/v1/health

The first start installs npm packages into a Docker volume, so it takes a minute.
Go code is rebuilt and restarted on save; the frontend uses Vite HMR. File
watching polls, so it also works on macOS and Windows bind mounts.

Stop with `Ctrl+C` or `make down`.

### Without Docker

Needs Go 1.24+ and Node 22 (`nvm use` reads `.nvmrc`):

```sh
make dev-local
```

## Make targets

| Target | What it does |
|---|---|
| `make dev` | api + web in Docker |
| `make dev-local` | api + web natively |
| `make test` | `go test -race ./...` and `tsc -b` |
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
docs/       architecture, ADRs, prototype, spec
```
