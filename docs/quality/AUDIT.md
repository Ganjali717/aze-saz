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
| A-002 | low | `features/catalog/catalog.css` (`content-visibility: auto; contain-intrinsic-size: auto 280px`) | The placeholder height (280 px) did not match the real cards: measured 336–366 px at 375/1440 and 374–486 px at 1024. The page height jumped by up to ~18 % while scrolling (scrollbar thumb jumps); full-page screenshots caught unrendered cards. Already visible cards did not move (the browser keeps them). | fixed in #78 (EM decision: keep content-visibility, real height: `auto 340px`, `auto 420px` at 768–1279); test `e2e/scroll-shift.pw.ts` (/seirler, /ashiqlar, /havalar × 375/1024/1440: visible cards move 0 px, page height changes ≤ 5 %; the old CSS fails it); snapshot harness made deterministic (BASELINE.md) |
| A-003 | medium | `features/cms/AuditPage.tsx` | Nested interactive content (WCAG 4.1.2): a link to the material inside `<summary>` of an audit entry. A screen reader reads a button that contains a link; clicking the link also toggles the entry. Found by axe on /cms/audit (not covered before: axe ran only on public routes). | fixed in #79: the link moved into the entry body; test `e2e/cms-axe.pw.ts` (axe on all 10 CMS sections at 375/1440 with a stubbed API; failed on audit before) |
| A-004 | low | `features/cms/ItemEditor.tsx` | No in-flight guard: a double click on «Yadda saxla» sent two PUTs (two identical versions and audit entries); on «Yarat» the second POST answered 409 «slug taken» although the item had been created (the editor saw an error). Workflow buttons: the second click failed (the server checks the transition), with a spurious error. | fixed in #80: one request at a time (`run` ignores calls while busy; buttons disabled); test `ItemEditor.double.test.tsx` (2 PUTs before, 1 after). Checked and not a bug: Inbox, SettingsPage, UsersPage send idempotent PUTs. |
| A-005 | high | `internal/research/research.go` (import) | Unmarked duplicates across the two research packages: 147 pairs of publications with the same title, authors and year (`pub-wiki-…` and `pub-…`), 23 % of the library listed twice. Only duplicates marked `possibleDuplicateOf` were folded. | fixed in #81: an exact match on normalised title + authors + year (only with an author or a year) is folded into the first record; the duplicate goes to its editor note (existing mechanism); relations are re-pointed to the kept record. On PostgreSQL: 648 → 534 publications, 0 pairs, 0 broken relations. Tests `TestPublicationsCleanAfterImport`, counts in `TestCandidatesAndDuplicatesAreNotRecords`. **Left:** 34 same-title pairs with no author and no year (nothing to prove they are the same work) → editors. |
| A-006 | medium | same | Publications without a title were imported (2; one public card without a title in the library). | fixed in #81: skipped and counted (`untitled_publications` in the import log); test. |
| A-007 | low | same | 78 publication slugs with stray hyphens (`niyazli-ocagi-` when the year is missing): ugly public URLs. | fixed in #81: `cleanSlug` drops leading, trailing and double hyphens; collisions are renamed by Reconcile as before (0 renames on the current data); test. |
| A-008 | high | `infra/caddy/Caddyfile` (Infra) + `cmd/api` | Caddy set its own `Content-Security-Policy` and replaced the application's CSP (#72): no `youtube-nocookie.com` in `frame-src`, no `i.ytimg.com` in `img-src`, no Turnstile in `connect-src`, so YouTube would be blocked in production. API answers and Go errors had no CSP at all. | **EM decision:** the CSP belongs to the application; Infra removes it from Caddy (Caddy keeps HSTS, Referrer-Policy, Permissions-Policy, COOP). Application side fixed in #83 (merged 88883f3): `web.SecurityHeaders` around the whole server sets the policy on **every** answer (pages and assets: the full policy with media origins, YouTube and Turnstile; `/api/`: `APICSP`, nothing may load or frame JSON; `/_media/`: `default-src 'none'; sandbox`, errors included) plus nosniff. Test `TestSecurityHeadersEverywhere` (200, 404, 405, API, media, page). Caddy part fixed by Infra in #89 (3cc4438): Caddy sets a CSP only when the answer has none. **Closed.** |
| A-009 | medium | `internal/cms/content.go` | Links in item fields (`sourceUrl`, `licenseUrl`, `pageUrl`, `sources[].url`, `meta.url`) were saved without a check: any editor could store `javascript:…` or `data:…`, which the public site puts into an `href` (React 18 does not block it). Stored XSS, mitigated by the CSP (`script-src 'self'` blocks `javascript:` links) but not prevented (ASVS 5.1). Settings, banner and menus were already checked. | fixed: `checkURLFields` on every save, recursive, for keys `url`/`…Url`: http(s) with a host or a site path; `//host`, `/\host`, `javascript:`, `data:`, `vbscript:` are refused. Test `TestItemLinksAreSafe` (all 8 bad links accepted before). Fixed in #84. |
| A-010 | low | `internal/httpapi/mediafiles.go` | The original file name of an upload was cut to 200 **bytes**: a long Azerbaijani name cut inside a 2-byte letter became invalid UTF-8, and PostgreSQL refuses such text, so the upload failed. | fixed: `uploadName` (no directories, ≤ 200 bytes, `strings.ToValidUTF8`); test `TestUploadName` (odd offset: the old cut gave invalid UTF-8). Fixed in #85. |
| A-011 | medium | `features/cms/cms.css`, `CmsTopbar.tsx` | At 320 px the CMS top bar was 65 px wider than the screen: the user menu («Çıxış») and the language fell off it, so on a narrow phone an editor could not sign out. Found by the new 320 px pass (the CMS was checked only at 375/1440). | fixed: below 480 px the bar shows icons only (brand text, search label, Ctrl K and «Sayta keç» text visually hidden, still read by screen readers); test `e2e/cms-axe.pw.ts` now also at 320 with a horizontal overflow check (12 sections failed before). Fixed in #86. |
| A-012 | medium | `features/cms` Desk, Inbox, UsersPage, AuditPage, SeoPage, TrashPage | When the CMS API failed, six sections showed empty lists as if there were no data («the trash is empty», no users, no audit entries); the editor never learned that the server had failed. Panel, editor and menus showed the error, but without `role="alert"` (not announced to screen readers). | fixed: `QueryError` shows the server message with `role="alert"` in each section; the three existing notes got `role="alert"`. Test `e2e/cms-errors.pw.ts` (10 sections with the API answering 500). |
| A-013 | medium | `features/cms/SettingsPage.tsx` | On an API error the settings page stayed at «Yüklənir…» forever. | fixed with A-012 (error shown); same test. |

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

- Manual pass: endpoints (validation, role matrix, pagination, transactions, EXPLAIN); CMS scenarios (double click, slow network, back/refresh); research import data; ASVS L2; mobile 320/375.
- Every test set ×3 (flaky tests). memory.pw.ts: the cause was a race (the click came before the button rendered; fixed in #72, 3/3 green locally).
- REPORT.md at the end.

## TS analyzers (main `037a434`)

- **tsc strict, eslint strict-type-checked + react-hooks:** already in CI with `--max-warnings=0`, 0 messages.
- **eslint-plugin-jsx-a11y (strict)** was run once with a separate config (the plugin does not declare support for ESLint 10, so `--legacy-peer-deps`; not added to the project). 20 messages:

| Rule | n | Verdict |
|---|---|---|
| no-noninteractive-tabindex | 7 | Not a bug. `tabindex=0` on `role=region` table wrappers and on a tabpanel: axe requires focusable scrollable regions; the WAI-ARIA tabs pattern. |
| no-noninteractive-element-interactions / no-static-element-interactions | 4 | Not a bug. `onKeyDown` on dialogs (focus trap, Esc) and closing on a backdrop click; Esc and a close button exist. |
| interactive-supports-focus (tablist) | 2 | False positive: the tabs are focusable (roving tabindex), not the tablist. |
| click-events-have-key-events, no-noninteractive-element-to-interactive-role (CmsSearch) | 4 | Not a bug. Combobox pattern: keys go to the input (`aria-activedescendant`), options are clickable. |
| no-autofocus (CmsSearch) | 1 | On purpose: focus moves into the modal search dialog when it opens. |
| media-has-caption (audio, video) | 2 | **Remaining (content).** Video has no captions (WCAG 1.2.2). The media page shows a transcript, but there are no caption files yet; that needs a WebVTT step in the pipeline (a feature). → REPORT. |

- **knip:** 11 unused exports, 5 unused exported types → dead code, REPORT. "Unused" `@fontsource/*` and `@lhci/cli` are false positives (used by `npm run fonts` and by CI through npx).
- **axe:** public routes at 375/1440 already in CI (`a11y.pw.ts`). CMS sections behind the login were never checked → new `e2e/cms-axe.pw.ts`, which found A-003.

## Manual pass — backend (main `c3812e4`)

- **Public endpoints, bad input:** 157 requests (13 collections × invalid limit/cursor/sort/unknown parameter/invalid UTF-8/5000-character query, path traversal in slugs, oversized slugs). Result: 146 × 400 and 5 × 404 with the JSON error body, 0 × 500. A 3000-letter «ə» query gets 400; the documented limits hold. No findings.
- **CMS access:** `TestSecurityRoleMatrix` covers all 35 CMS routes against the 4 roles (newer routes included). CSRF, brute force, session lifetime, no-store, logs without secrets: existing security tests. No findings.

## Manual pass — research data (PostgreSQL, full import)

- **Encoding:** every text column of every content table: no mojibake (UTF-8 read as Latin-1), no U+FFFD, no Cyrillic «ә» in place of «ə», no zero-width or control characters. One double space in a source title and 70 in editor notes: not visible (HTML collapses spaces), left as in the sources.
- **Empty fields:** ashiqs, havas and places all have names; publications: A-006.
- **Duplicates:** A-005; ashiq and hava names are unique.
- **Links:** 0 relations with a missing end, 0 invalid (import report).
- **Indexes:** every foreign key from a derived table to `items(kind, id)` is served by the derived table's primary key on `id`; the Seq Scans seen now are only because the tables are small (≤ 650 rows). No finding.

## Manual pass — ASVS L2 (in progress)

- **V14.4 headers:** production headers come from Caddy (`infra/caddy/Caddyfile`): HSTS, nosniff, Referrer-Policy, Permissions-Policy, COOP and a CSP. The app adds its own CSP and nosniff to pages (#72); the CMS API sends `no-store`. Conflict between the two CSPs: A-008.
- **V2/V3 authentication and sessions, V4 access, V13 API:** the existing security tests (TOTP, lockout, no user enumeration, CSRF, session lifetime, role matrix of all 35 CMS routes, no-store, logs without secrets) plus the bad-input probe (0 × 500). No new findings.
- **V5 output encoding / XSS:** no raw-HTML sinks in the frontend (`dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`: none). Links from CMS data: settings, banner and menus were already checked; item fields → A-009.
- **V12 files:** upload size limit (`MaxBytesReader`), the server names the file, quarantine, type by content (`Detect`), re-encoding, PDF scanned fail-closed (#74), `/_media` with `sandbox` CSP; original name → A-010.
- **V10 SSRF:** the only outgoing calls are oEmbed (fixed host, no redirects, #72), Turnstile and S3 at configured addresses. No finding.
- **V7 logs:** `TestSecurityLogsCarryNoSecrets` (no passwords, tokens, DSN or signed URLs in logs). No finding.
- **Mobile 320/375:** all public routes — `responsive.pw.ts` at 320 and 375, 98/98 (overflow, clipping, overlap, touch targets). CMS sections: A-011.
- **CMS with API errors:** A-012, A-013.
- **Still to do:** CMS back/refresh and slow network, REPORT.md.
