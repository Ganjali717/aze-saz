import { writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { audit } from './audit';
import { routes, widths } from './routes';

// M2.9 (EM): every route at every width — no horizontal scroll, nothing
// outside the viewport, no overlapping tap targets, and targets ≥ 44×44 px
// up to 1024 px. A full-page screenshot of each is kept as a CI artifact.
for (const width of widths) {
  test.describe(`${String(width)} px`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const r of routes) {
      test(r.name, async ({ page }, info) => {
        await page.goto(r.path);
        await page.waitForLoadState('networkidle');
        await page.evaluate(() => document.fonts.ready);
        const report = await audit(page, width <= 1024);
        await page.screenshot({ path: info.outputPath(`${r.name}-${String(width)}.png`), fullPage: true });
        writeFileSync(info.outputPath('layout.json'), JSON.stringify({ route: r.name, width, ...report }));
        expect.soft(report.overflowX, 'horizontal scroll').toBeLessThanOrEqual(0);
        expect.soft(report.outside, 'outside the viewport').toEqual([]);
        expect.soft(report.overlaps, 'overlapping tap targets').toEqual([]);
        expect.soft(report.spill, 'labels spilling out of their control').toEqual([]);
        expect.soft(report.small, 'tap targets under 44×44').toEqual([]);
      });
    }
  });
}

// Phone in landscape and the menu / search overlays at 320 px (not in the
// GitHub smoke).
test.describe('landscape phone 844×390', () => {
  test.skip(!!process.env.E2E_SMOKE, 'smoke: 1280 only');
  test.use({ viewport: { width: 844, height: 390 } });
  for (const r of routes.filter((x) => ['home', 'ashiqs', 'ashiq', 'hava'].includes(x.name))) {
    test(r.name, async ({ page }) => {
      await page.goto(r.path);
      await page.waitForLoadState('networkidle');
      const report = await audit(page, true);
      expect.soft(report.overflowX).toBeLessThanOrEqual(0);
      expect.soft(report.outside).toEqual([]);
      expect.soft(report.small).toEqual([]);
    });
  }
});

test.describe('overlays at 320 px', () => {
  test.skip(!!process.env.E2E_SMOKE, 'smoke: 1280 only');
  test.use({ viewport: { width: 320, height: 640 } });
  test('mobile menu', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Menyunu aç' }).click();
    const report = await audit(page, true);
    expect.soft(report.overflowX).toBeLessThanOrEqual(0);
    expect.soft(report.small).toEqual([]);
  });
  test('search overlay fills the screen', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Axtarış (Ctrl+K)' }).click();
    // Measure after the opening scale animation has finished.
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    const box = await page.getByRole('dialog', { name: 'Axtarış' }).boundingBox();
    expect(box?.width).toBe(320);
    const report = await audit(page, true);
    expect.soft(report.small).toEqual([]);
  });
});
