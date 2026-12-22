import { test } from '@playwright/test';
import { routes } from './routes';

// Audit baseline (EM 2026-12-22): a full-page screenshot of every route at
// 375/1024/1440. Runs only with SNAPSHOT_DIR set; compare runs with
// scripts/audit/compare_shots.py.
const dir = process.env.SNAPSHOT_DIR;
for (const width of [375, 1024, 1440]) {
  test.describe(`snapshot ${String(width)}`, () => {
    test.skip(!dir, 'SNAPSHOT_DIR not set');
    test.use({ viewport: { width, height: 900 } });
    for (const r of routes) {
      test(r.name, async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto(r.path);
        await page.waitForLoadState('networkidle');
        // Lazy pages show a loading line first: wait for the page itself.
        await page.waitForFunction(() => !document.querySelector('.page-loading'));
        await page.evaluate(() => document.fonts.ready);
        // content-visibility skips cards far from the viewport; a
        // full-page screenshot would catch them at random (A-002). The
        // harness renders them all; layout is the same either way.
        await page.addStyleTag({ content: '* { content-visibility: visible !important; }' });
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        await page.screenshot({ path: `${dir ?? ''}/${r.name}-${String(width)}.png`, fullPage: true, animations: 'disabled' });
      });
    }
  });
}
