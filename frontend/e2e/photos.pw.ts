import { expect, test } from '@playwright/test';

// QA #220: 27 empty frames. A picture the browser cannot load says so, and
// keeps its title, author and source.
test('a picture that does not load is words, not an empty frame', async ({ page }) => {
  const im = (id: string, url: string) => ({
    id, slug: id, title: `Foto ${id}`, file: 'x.jpg', url, pageUrl: 'https://az.wikipedia.org/wiki/Fayl:x.jpg', author: 'A. Müəllif', licenses: ['CC0'], taken: null, subject: null,
    sourceStatus: 'confirmed', rights: 'open', isSample: false, updatedAt: '2026-12-25T00:00:00Z',
  });
  await page.route('**/api/v1/images*', (r) =>
    r.fulfill({ json: { items: [im('a', 'https://upload.wikimedia.org/wikipedia/commons/a/ab/x.jpg'), im('b', '/favicon.svg')], total: 2, facets: {}, nextCursor: null } }));
  await page.goto('/goyce/fotolar');
  const items = page.locator('.gallery-item');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0).getByText('Şəkil hələ yüklənməyib.')).toBeVisible();
  await expect(items.nth(0).locator('img')).toHaveCount(0);
  await expect(items.nth(0)).toContainText('A. Müəllif');
  await expect.poll(() => items.nth(1).locator('img').evaluate((x: HTMLImageElement) => x.naturalWidth)).toBeGreaterThan(0);
});
