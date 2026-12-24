import { expect, test } from '@playwright/test';
import { answers, stub } from './cmsStub';
import { axe } from './cmsRows';

// Every other list of the office turns its pages the same way (EM 24.12):
// the server is asked for one page, the address holds it, a filter starts anew.
const lists: { name: string; path: string; api: string; filter?: [button: RegExp, item: string, query: string] }[] = [
  { name: 'trash', path: '/cms/zibil', api: 'trash' },
  { name: 'media', path: '/cms/media', api: 'library' },
  { name: 'inbox', path: '/cms/moderasiya', api: 'submissions', filter: [/^Status/, 'Yeni', 'status=yeni'] },
  { name: 'translations', path: '/cms/tercume', api: 'translations' },
  { name: 'audit', path: '/cms/audit', api: 'audit', filter: [/^Tarix/, 'bu gün', 'days=today'] },
  { name: 'users', path: '/cms/istifadeci', api: 'users' },
  { name: 'redirects', path: '/cms/seo', api: 'redirects' },
];

for (const l of lists) {
  test(`pages of ${l.name}`, async ({ page }) => {
    await stub(page);
    const asked: URLSearchParams[] = [];
    await page.route(`**/api/v1/cms/${l.api}?*`, async (route) => {
      const q = new URL(route.request().url()).searchParams;
      asked.push(q);
      await route.fulfill({ json: { ...(answers[l.api] as object), total: 120, page: Number(q.get('page')), pageSize: Number(q.get('pageSize')) } });
    });
    await page.goto(l.path);
    const at = page.locator('.cms-paging p');
    await expect(at).toHaveText('1–50 / 120');
    expect([asked[0]?.get('page'), asked[0]?.get('pageSize')]).toEqual(['1', '50']);
    const nav = page.getByRole('navigation', { name: 'Səhifələmə' });
    await nav.getByRole('button', { name: 'Səhifə 3', exact: true }).click();
    await expect(at).toHaveText('101–120 / 120');
    await expect(page).toHaveURL(/page=3&size=50/);
    // The line under the table follows the address at once; the request comes a moment later.
    await expect.poll(() => asked.at(-1)?.get('page')).toBe('3');
    await expect(nav.getByRole('button', { name: 'Növbəti səhifə' })).toBeDisabled();
    await axe(page);
    await page.reload();
    await expect(at).toHaveText('101–120 / 120');
    if (l.filter) {
      await page.getByRole('button', { name: l.filter[0] }).click();
      await page.getByRole('menuitemradio', { name: l.filter[1], exact: true }).click();
      await expect(page).toHaveURL(new RegExp(l.filter[2]));
      expect(page.url()).not.toContain('page=');
      await expect(at).toHaveText('1–50 / 120');
    }
    await page.goto(l.path);
    await page.getByRole('combobox', { name: 'Səhifədə' }).selectOption('25');
    await expect(at).toHaveText('1–25 / 120');
    await expect.poll(() => asked.at(-1)?.get('pageSize')).toBe('25');
  });
}
