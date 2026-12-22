# Audit baseline

What every audit PR is compared against (EM, 22.12.2026).

| What | How | Where (sandbox) |
|---|---|---|
| 86 public API answers on the sample seed (memory mode) | `python3 scripts/audit/snapshot_api.py http://127.0.0.1:4173 OUT` | `audit/baseline-api` |
| 108 full-page screenshots: 36 routes × 375/1024/1440 | `SNAPSHOT_DIR=OUT npx playwright test e2e/snapshot.pw.ts` | `audit/baseline-shots` |

Compare: `diff -r` for the API; `python3 scripts/audit/compare_shots.py BEFORE AFTER` for screenshots (a change is > 0.1 % of pixels or a different size). Every difference must be a fixed bug (named in AUDIT.md) or is reverted.

**Determinism.** Two runs on the same commit give 0 differences:
- the harness waits for the lazy page (`.page-loading` gone) and the fonts;
- it renders every `content-visibility` card before the full-page screenshot (A-002).

**History**
- 254e2dc (first baseline): the screenshots were not deterministic on catalog pages (A-002), so the baseline was retaken with the fixed harness.
- 389b0a0 + A-002 (`audit/03`):
  - the API is identical to 254e2dc;
  - the screenshots differ from 254e2dc taken with the same harness only on /notlar and /seirler — A-001 «Hava::» → «Hava:»;
  - this run is the baseline from here on.
