# AGENTS.md

How work on this repository is split between people and agents. Read this first,
then the documents it links.

## Roles

| Role | Who | Owns |
|---|---|---|
| Ganjali | repository owner | product decisions, domain, accounts, secrets, merges with EM |
| EM | Engineering Manager agent | tasks, stage acceptance ("принято"), architecture and ADRs, merges to `main` |
| Developer | agent | application code: `backend/`, `frontend/`, `assets/`, `scripts/`, `docker-compose.yml` (dev), CI in `.github/workflows/ci.yml` and `security.yml` |
| Infra | agent | `infra/`, `docs/infra/`, `.github/workflows/deploy*` — servers, DNS, Caddy, TLS, backups, deploy |

Briefs: [Developer](docs/agents/DEVELOPER.md) · [Infra](docs/agents/INFRA.md).

Rules of the road:

- Stay inside your folders. A change in someone else's area is proposed to EM in your report, not committed.
- `docs/ARCHITECTURE.md`, `docs/adr/` and `docs/SECURITY.md` change only with EM's agreement.
- Contradictions between documents go to EM. Priority: EM's instruction → ARCHITECTURE → spec (TZ) → prototype.
- Secrets never enter git or chat. Configuration comes from env; see `.env.example`.

## Branches, commits, PRs

- Branch per stage or task: `feat/m1-domain-api`, `chore/...`, `infra/i1-hardening`.
- [Conventional Commits](https://www.conventionalcommits.org/): `feat(backend): …`, `ci: …`, `docs: …`.
- One PR per stage, using the PR template checklist. CI (`CI` and `Security`) must be green.
- Only EM or Ganjali merge into `main`, after EM's "принято".

## Stage report (to EM)

```
Этап: M_
Сделано: …
Как проверить: команды / URL
Отклонения от архитектуры: … (или «нет»)
Риски / вопросы к EM: …
Следующий шаг: …
```

## Code conventions

- Code comments in English, UI strings in Azerbaijani (`frontend/src/i18n/az.ts`).
- Brand name and site URL only in `frontend/src/config/brand.ts`; backend uses `BASE_URL`.
- Backend: `httpapi` has one file per resource (`ashiq.go`, `hava.go`, …); shared code lives in `router.go`, `middleware.go`, `respond.go`. Seed data is JSON in `internal/seed/` loaded with `go:embed`. The API contract is `docs/api/openapi.yaml` and changes in the same PR as the endpoints.
- Frontend: `app/` (App, routes, providers), `features/<domain>/` (api, hooks, components), `components/ui` and `components/layout`, `lib/`, `styles/tokens.css` for design tokens. Pages stay thin and only compose features.
- Tests are written with the code; `make test` and `make lint` pass before every PR.

## Monthly maintenance

Once a month Developer opens a `chore: deps` PR: check the pinned scanner versions in `.github/workflows/security.yml` (gitleaks, govulncheck, gosec) and the Go minor version, and review open Dependabot PRs.

## Reference

- [Architecture](docs/ARCHITECTURE.md) · [ADRs](docs/adr/) · [Security](docs/SECURITY.md) · [API inventory](docs/api/ENDPOINTS.md)
- [Spec (TZ v1.0)](docs/spec/) · [Prototype v2](docs/design/prototype-v2.html) · [Infra plan](docs/infra/PLAN.md)
