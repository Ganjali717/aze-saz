import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// QA #227: the mark of a draft on a coloured tile. The sample data has no
// drafts, so every tune of the page is made one.
test('marks on coloured tiles are readable', async ({ page }) => {
  await page.route(/\/api\/v1\/havas(\?.*)?$/, async (r) => {
    const res = await r.fetch();
    return r.fulfill({ response: res, body: (await res.text()).replaceAll('"isSample":true', '"isSample":true,"isDraft":true') });
  });
  await page.goto('/havalar');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('.tile .badge.draft').first()).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).include('main').withRules(['color-contrast']).analyze();
  expect(violations.flatMap((v) => v.nodes.map((n) => n.target.join(' ')))).toEqual([]);
});
