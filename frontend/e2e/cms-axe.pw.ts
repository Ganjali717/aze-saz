import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { sections, stub } from './cmsStub';

// Audit: axe (WCAG 2.x A/AA) on every CMS section behind the login, at 320,
// 375 and 1440, and no horizontal overflow. The CMS API is stubbed: the e2e server has no database.
for (const width of [320, 375, 1440]) {
  test.describe(`CMS axe ${String(width)} px`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const s of sections) {
      test(s, async ({ page }) => {
        await stub(page);
        await page.goto(`/cms/${s}`);
        await page.waitForLoadState('networkidle');
        await expect(page.locator('.cms-rail')).toBeVisible();
        await expect(page.locator('h1')).toHaveCount(1);
        // Nothing wider than the screen (tables scroll inside their region).
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow).toBeLessThanOrEqual(0);
        const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([]);
      });
    }
  });
}
