import { expect, test } from '@playwright/test';

// QA #249: after the second «Daha çox göstər» the whole list went away. To
// the end of a long list, over a page that fails once.
test('the library to its last book; a failed part keeps what is loaded', async ({ page }) => {
  const all = Array.from({ length: 130 }, (_, i) => ({
    id: `p-${String(i)}`, slug: `p-${String(i)}`, title: `Kitab ${String(i + 1)}`, type: 'kitab', authors: ['M. Müəllif'], year: 1990, field: null, abstract: null, meta: {},
    sourceStatus: 'confirmed', rights: 'open', isSample: false, updatedAt: '2026-12-25T00:00:00Z',
  }));
  // The app asks a second time by itself, so it fails twice.
  let failures = 2;
  await page.route('**/api/v1/publications?*', async (r) => {
    const q = new URL(r.request().url()).searchParams;
    const [from, limit] = [Number((q.get('cursor') ?? '0').split('-')[0]), Number(q.get('limit'))];
    if (from >= 48 && failures > 0) {
      failures--;
      return r.fulfill({ status: 400, json: { error: { code: 'bad_request', message: 'x' } } });
    }
    // As long as the cursor of a real title.
    const next = from + limit < all.length ? `${String(from + limit)}-${'a'.repeat(1500)}` : null;
    return r.fulfill({ json: { items: all.slice(from, from + limit), total: all.length, facets: { type: [{ value: 'kitab', count: all.length }] }, nextCursor: next } });
  });
  await page.goto('/kitabxana');
  const rows = page.locator('.book-row');
  await expect(rows).toHaveCount(24);
  await page.getByRole('button', { name: 'Daha çox göstər' }).click();
  await expect(rows).toHaveCount(48);
  await page.getByRole('button', { name: 'Daha çox göstər' }).click();
  await expect(page.getByRole('alert')).toHaveText('Növbəti hissə yüklənmədi.');
  await expect(rows).toHaveCount(48);
  await page.getByRole('button', { name: 'Yenidən cəhd et' }).click();
  await expect(rows).toHaveCount(72);
  while (await page.getByRole('button', { name: 'Daha çox göstər' }).isVisible()) {
    const n = await rows.count();
    await page.getByRole('button', { name: 'Daha çox göstər' }).click();
    await expect.poll(() => rows.count()).toBeGreaterThan(n);
  }
  await expect(rows).toHaveCount(130);
  await expect(page.getByRole('link', { name: 'Kitab 130', exact: true })).toBeVisible();
});
