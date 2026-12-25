import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { Home } from '../src/api/types';
import { shot } from './cmsRows';
import { layoutAudit } from './layoutAudit';

// Ganjali 25.12: a poem without a text is not on the site. Until the first
// text is there the section says so, and no page counts «0 şeir».
async function noPoems(page: Page) {
  await page.route('**/api/v1/poems?*', (r) => r.fulfill({ json: { items: [], total: 0, nextCursor: null, facets: {} } }));
  await page.route('**/api/v1/home*', async (r) => {
    const res = await r.fetch();
    const home = (await res.json()) as Home;
    await r.fulfill({ response: res, json: { ...home, counts: { ...home.counts, poems: 0 }, verses: [] } });
  });
}

const words = { az: 'Şeirlər hazırlanır', en: 'The poems are being prepared', ru: 'Стихи готовятся' } as const;
for (const [lang, title] of Object.entries(words)) {
  for (const width of [390, 1440]) {
    test(`${lang} ${String(width)}: the empty section and the home page`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await noPoems(page);
      await page.goto(`/seirler?lang=${lang}`);
      await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
      await expect(page.getByRole('main').getByRole('searchbox')).toHaveCount(0);
      await page.waitForLoadState('networkidle');
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
      expect(await layoutAudit(page)).toEqual([]);
      expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([]);
      await shot(page, `seirler-bos-${lang}-${String(width)}`);
      await page.goto('/');
      await expect(page.locator('.hero .lead')).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expect(page.getByRole('main').getByText(/(^|[^0-9])0 (şeir|mətn|poems|texts|стих|текст)/i)).toHaveCount(0);
    });
  }
}
