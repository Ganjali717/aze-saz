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
| A-001 | low | `features/poems/PoemCard.tsx`, `features/havas/HavaTabs.tsx` | «Hava::» with a double colon: `profile.sungTo` already ends with «:». Visible on /seirler, poem cards, notations of a hava. | fixed, test `PoemCard.test.tsx` |
| A-002 | low | `features/catalog/catalog.css` (`content-visibility: auto; contain-intrinsic-size: auto 280px`) | Cards below the screen are not rendered until scrolled to; the placeholder height differs from the real card, so the page height jumps while scrolling (layout shift) and full-page screenshots show empty cards. Reproduce: /seirler, two full-page screenshots in a row differ. | open: being measured |
