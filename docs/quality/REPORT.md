# Audit report (EM, 22.12.2026)

Full audit of backend and frontend: fixes only, each with a regression test that fails before the fix. Details, how to reproduce, and the verdict on every analyzer message: [AUDIT.md](AUDIT.md). Baseline and comparison method: [BASELINE.md](BASELINE.md).

## Found and fixed

| Severity | Found | Fixed | Findings (PR) |
|---|---|---|---|
| critical | 0 | 0 | — |
| high | 2 | 1 + 1 app side | A-005 duplicate publications (#81); A-008 CSP: the application side is fixed (#83), the Caddy line is Infra's |
| medium | 6 | 6 | A-003 link inside `<summary>` (#79), A-006 untitled publications (#81), A-009 `javascript:` links in item fields (#84), A-011 CMS top bar at 320 px (#86), A-012 CMS lists hide API errors and A-013 endless loading in settings (#87) |
| low | 5 | 5 | A-001 «Hava::» (#76), A-002 card placeholder height (#78), A-004 double submit in the editor (#80), A-007 slugs with stray hyphens (#81), A-010 upload name cut inside a UTF-8 letter (#85) |
| **Total** | **13** | **12 + 1 half** | |

Checked without findings:
- public endpoints with bad input (157 requests, 0 × 500);
- the role matrix (all 35 CMS routes);
- CSRF, sessions, lockout, logs without secrets;
- SSRF (only oEmbed, fixed host);
- file uploads (except A-010);
- data encoding (no mojibake, no look-alike letters);
- relations in the research data;
- foreign-key indexes;
- mobile layout of the public routes at 320/375 (98/98).

## What is left and why

1. **A-008, Caddy part (Infra).** `infra/caddy/Caddyfile` still sets its own `Content-Security-Policy`, which replaces the application's: YouTube media would be blocked in production. Per EM's decision, Infra removes the line. The application already sends the right policy on every answer (#83).
2. **Video captions (WCAG 1.2.2).** Not a code bug: there are no caption files. A task for after L10N (EM): WebVTT upload in the CMS, tracks in the player, AZ/EN/RU.
3. **34 same-title publication pairs with no author and no year.** Nothing shows they are the same work, so they are not merged automatically. EM decision: a «Ehtimal olunan dublikatlar» list on the CMS dashboard with a merge button and «Dublikat deyil» (remembered). **Note:** a merge tool does not exist yet (it is in the remainder of the extended CMS, «merging duplicates»). The list needs it, so it belongs with that work.
4. **Warning about unsaved changes when leaving the editor or reloading.** A planned feature (remainder of the CMS), not a regression; the editor already shows «Saxlanmamış dəyişikliklər».

## Refactoring suggestions (not done)

- **Errors:** compare with `errors.Is`, not `==`. Today the stores return the sentinel unwrapped (navdocs, settings, postgres/seo); any future wrapping would break it silently.
- **Dead code:**
  - Go: `media.copyFile`, `service.countVisible`;
  - TS (knip): 11 unused exports and 5 unused types.
- **CMS data fetching:** every section handles loading and errors by hand. A shared wrapper around `useQuery` with loading, error (`QueryError`) and empty states would remove the class of bugs A-012/A-013.
- **Link fields:** validated by key name (`url`, `…Url`). A typed `Link` in the domain model would make it explicit.
- **Importer:** the duplicate rule (normalised title + authors + year) and the slug cleaning could live in one «normalise publication» step.
- **Headers:** after Infra removes the Caddy CSP, document in SECURITY.md who sets which header (app: CSP and nosniff; Caddy: HSTS, Referrer-Policy, Permissions-Policy, COOP).
- **CI robustness:** on #87 `apt-get install ffmpeg` in the `backend` job took 21 minutes (Ubuntu mirror), and the job has no `timeout-minutes` (default 6 hours). Suggestion: `timeout-minutes` on every job and an apt retry with a timeout (or a cached ffmpeg).
- **Style:** ST1005 (error strings with punctuation in the CLI usage text), ST1023.

## Metrics before and after

| | Before (254e2dc) | After (audit) |
|---|---|---|
| Initial JS (gzip) | 96.2 KB | 96.5 KB (budget 180 KB) |
| Go test functions | 135 | 139 + new cases in existing tests |
| Vitest tests | 195 | 199 |
| Playwright spec files | 5 | 9 (+scroll-shift, cms-axe, cms-errors, snapshot) |
| axe coverage | public routes at 375/1440 | + all 10 CMS sections at 320/375/1440 |
| Publications in the library (full import) | 648 (147 duplicate pairs) | 534 (0 exact pairs) |
| API snapshots on the seed | 86 | identical |
| Route screenshots | 108, not deterministic on catalogs | 108, deterministic; differ only where A-001 changed «Hava::» |

Lighthouse and memory budgets: thresholds unchanged and not weakened. They run in CI on the `full` label and daily; the changes here do not touch the measured pages except A-001/A-002 (text and placeholder height only).
