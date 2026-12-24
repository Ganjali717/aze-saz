import { expect, test, type Page } from '@playwright/test';
import { axe, board, dashboard, editors, row, session, shot } from './cmsRows';

// CSV: the export carries the filter; the import shows every row first,
// applies in parts and reports (C2, part 3).
const statuses = ['create', 'update', 'error', 'same'] as const;
const report = (n: number) => Array.from({ length: n }, (_, i) => {
  const status = statuses[i % 4] ?? 'same';
  return {
    line: i + 2, kind: 'poem', id: `poem-${String(i)}`, title: `Nümunə şeir ${String(i + 1)}`, status, changes: status === 'update' ? ['topic', 'text', 'tags'] : [],
    ...(status === 'error' ? { code: 'invalid', message: 'slug: lowercase latin letters, digits and hyphens' } : {}),
  };
});

async function stub(page: Page, opts: { bad?: string; rows?: number } = {}) {
  const asked: string[] = [];
  const rows = report(opts.rows ?? 8);
  await page.route('**/api/v1/cms/**', async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname.replace('/api/v1', '');
    if (p === '/cms/session') return route.fulfill({ json: session });
    if (p === '/cms/dashboard') return route.fulfill({ json: dashboard });
    if (p === '/cms/board') return route.fulfill({ json: board() });
    if (p === '/cms/editors') return route.fulfill({ json: editors });
    if (p === '/cms/items') return route.fulfill({ json: { items: [row('poem', 'a', 'Nümunə şeir')], total: 1, page: 1, pageSize: 50, counts: { poem: 1 } } });
    if (p === '/cms/export') {
      asked.push(p + url.search);
      return route.fulfill({ headers: { 'content-disposition': 'attachment; filename="materiallar.csv"' }, contentType: 'text/csv', body: 'kind;id\r\n' });
    }
    if (p !== '/cms/import') return route.fulfill({ json: { items: [] } });
    asked.push(p + url.search);
    if (opts.bad) return route.fulfill({ status: 422, json: { error: { code: 'invalid', message: opts.bad } } });
    const from = Number(url.searchParams.get('from') ?? 0);
    const to = Number(url.searchParams.get('to') ?? rows.length);
    return route.fulfill({ json: { rows: rows.slice(from, to), total: rows.length } });
  });
  return asked;
}
const file = { name: 'seirler.csv', mimeType: 'text/csv', buffer: Buffer.from('kind;slug;title\npoem;a;A\n') };
async function openImport(page: Page) {
  await page.getByRole('button', { name: /İxrac/ }).click();
  await page.getByRole('menuitem', { name: 'CSV-dən idxal et…' }).click();
}

for (const width of [1440, 390]) {
  test(`import at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    await stub(page);
    await page.goto('/cms/material');
    await openImport(page);
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('link', { name: 'Nümunə fayl' })).toHaveAttribute('href', /template=1&kind=ashiq$/);
    await axe(page);
    await dialog.locator('input[type=file]').setInputFiles(file);
    await expect(dialog.getByRole('button', { name: 'Tətbiq et (4)' })).toBeVisible();
    await expect(dialog.getByRole('row').nth(2)).toContainText('Dəyişəcək Mövzu, Mətn, Etiketlər');
    await expect(dialog.getByRole('row').nth(3)).toContainText('Ünvan adı (slug): yalnız kiçik latın hərfləri');
    await axe(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await shot(page, `c2-csv-${String(width)}`);
  });
}

test('a long file is applied in parts and reported', async ({ page }) => {
  const asked = await stub(page, { rows: 120 });
  await page.goto('/cms/material');
  await openImport(page);
  const dialog = page.getByRole('dialog');
  await dialog.locator('input[type=file]').setInputFiles(file);
  await dialog.getByRole('button', { name: 'Tətbiq et (60)' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Hazırdır: 60 material yazıldı, 30 sətirdə xəta.');
  expect(asked).toEqual(['/cms/import', '/cms/import?apply=1&from=0&to=50', '/cms/import?apply=1&from=50&to=100', '/cms/import?apply=1&from=100&to=150']);
  await dialog.getByRole('button', { name: 'Xəta 30' }).click();
  await expect(dialog.locator('tbody tr')).toHaveCount(30);
  const saved = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Xətaları yüklə (CSV)' }).click();
  expect((await saved).suggestedFilename()).toBe('xetalar.csv');
});

test('a wrong file says what to do', async ({ page }) => {
  await stub(page, { bad: 'file: unknown column "adı"' });
  await page.goto('/cms/material');
  await openImport(page);
  const dialog = page.getByRole('dialog');
  await dialog.locator('input[type=file]').setInputFiles(file);
  await expect(dialog.locator('p.note.pom')).toHaveText('Naməlum sütun: «adı». Sütun adlarını nümunə fayldan götürün.');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('the export has the current filter', async ({ page }) => {
  const asked = await stub(page);
  await page.goto('/cms/material?kind=poem&workflow=draft');
  await page.getByRole('button', { name: /İxrac/ }).click();
  const saved = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'İdxal üçün CSV (bütün sahələr)' }).click();
  expect((await saved).suggestedFilename()).toBe('materiallar.csv');
  expect(asked).toEqual(['/cms/export?kind=poem&workflow=draft']);
});
