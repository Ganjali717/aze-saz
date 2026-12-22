import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { routes } from './routes';

// axe-core, WCAG 2.x A and AA, at 375 and 1440 px: no violations (EM M2.9).
// GitHub CI smoke (E2E_SMOKE=1, free tier): 1280 px only.
for (const width of process.env.E2E_SMOKE ? [1280] : [375, 1440]) {
  test.describe(`axe ${String(width)} px`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const r of routes) {
      test(r.name, async ({ page }) => {
        await page.goto(r.path);
        await page.waitForLoadState('networkidle');
        const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        const found = result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
        expect(found).toEqual([]);
      });
    }
  });
}
