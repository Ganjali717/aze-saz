# Audit (EM, 22.12.2026)

Full audit of backend and frontend. Minimal fixes only, each with a
regression test that fails before the fix. Refactoring ideas go to
REPORT.md, not into code.

**Baseline** (main `254e2dc`):
- 86 API answers on the sample seed (`scripts/audit/snapshot_api.py`);
- 108 full-page screenshots (36 routes × 375/1024/1440, `frontend/e2e/snapshot.pw.ts`, runs only with `SNAPSHOT_DIR`);
- after every PR the run is repeated and compared (`diff -r`, `scripts/audit/compare_shots.py`);
- a repeat run on the same commit gave identical API answers; screenshots differed only on `/seirler` (A-002).

Severity: critical · high · medium · low.

| ID | Severity | Where | What, how to reproduce | Status |
|---|---|---|---|---|
| A-001 | low | `features/poems/PoemCard.tsx`, `features/havas/HavaTabs.tsx` | «Hava::» with a double colon: `profile.sungTo` already ends with «:». Visible on /seirler, poem cards, notations of a hava. | fixed in #76, test `PoemCard.test.tsx` |
| A-002 | low | `features/catalog/catalog.css` (`content-visibility: auto; contain-intrinsic-size: auto 280px`) | The placeholder height (280 px) did not match the real cards: measured 336–366 px at 375/1440 and 374–486 px at 1024. The page height jumped by up to ~18 % while scrolling (scrollbar thumb jumps); full-page screenshots caught unrendered cards. Already visible cards did not move (the browser keeps them). | fixed (EM decision: keep content-visibility, real height: `auto 340px`, `auto 420px` at 768–1279); test `e2e/scroll-shift.pw.ts` (/seirler, /ashiqlar, /havalar × 375/1024/1440: visible cards move 0 px, page height changes ≤ 5 %; the old CSS fails it); snapshot harness made deterministic (BASELINE.md) |

## Go analyzers (main `99ca9c9`)

Tools: staticcheck (latest, built with Go 1.26) and golangci-lint v2 with errcheck, govet, staticcheck, gosec, bodyclose, sqlclosecheck, rowserrcheck, contextcheck, nilerr, exhaustive, errorlint, noctx, ineffassign, unused (`db/` generated code excluded). 52 messages, sorted by hand:

| Message | Verdict |
|---|---|
| `router.go:218` G710 open redirect | **Not a bug.** The target comes from the DB, and `cms.cleanPath` accepts only site paths (no `//`, no `\`, no full URLs; tested in #53). The query is appended as `?…`. |
| `cms.go:195/250` G124 cookie attributes | **Not a bug.** HttpOnly + SameSite=Strict always; `Secure` is off only in development (`secureCookies`). |
| `web.go:255` G705 XSS | **Not a bug.** Writes precompressed build files with their own Content-Type and `nosniff`. |
| `search/az.go:106` SA4004 loop always ends | **Not a bug.** `Letter` looks only at the first rune on purpose. |
| errorlint `==`/`!=` with `ErrNotFound` (navdocs, settings, postgres/seo, middleware) | Works today: the stores return the unwrapped sentinel. Fragile → REPORT (refactoring). |
| errorlint `%v` instead of `%w` (clamd, scandir) | On purpose: the cause is text; `ErrScanPending` stays wrapped. Not a bug. |
| errcheck: `fmt.Fprint*` to stdout in CLI, `sqlDB.Close` in migrate | Not bugs: a write error to the terminal changes nothing; Close after migrations. → REPORT. |
| exhaustive: `switch` on Rights/slog.Kind with a deliberate default | Not bugs: the default is the safe branch (no URL). |
| contextcheck: `main.go:194`, `recoverPanics` | Background context on shutdown / panic logging is intended. |
| unused: `media.copyFile`, `service.countVisible` | Dead code after earlier changes → REPORT (remove when refactoring). |
| ST1005, ST1023 | Style → REPORT. |
| noctx / gosec in tests | Tests only. |

No critical or high findings from the analyzers.

## Still to do in the audit

- TS: eslint strict-type-checked + jsx-a11y, knip; axe on every route at 320/375.
- Manual pass: endpoints (validation, role matrix, pagination, transactions, EXPLAIN); CMS scenarios (double click, slow network, back/refresh); research import data; ASVS L2; mobile 320/375.
- Every test set ×3 (flaky tests). memory.pw.ts: the cause was a race (the click came before the button rendered; fixed in #72, 3/3 green locally).
- REPORT.md at the end.
