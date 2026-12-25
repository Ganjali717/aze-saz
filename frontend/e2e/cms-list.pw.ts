import { expect, test, type Page } from '@playwright/test';
import { axe, board, dashboard, editors, row, session, shot } from './cmsRows';

// «Materiallar» after mockup A03. The first rows are the ones of the mockup
// (sample titles), then enough for 26 pages.
const NOW = new Date('2026-12-23T12:00:00Z');
const nigar = { id: 'u2', email: 'nigar.m@example.az' };
const ramil = { id: 'u3', email: 'ramil.h@example.az' };
const me = { id: 'u1', email: 'redaktor@example.az' };
const TOTAL = 1278;
const all = [
  row('ashiq', 'numune-1', 'Nümunə aşıq', { workflow: 'in_edit', filled: 70, missingRequired: [], missingRecommended: ['bio', 'portrait'], assignee: nigar, updatedAt: '2026-12-23T11:48:00Z' }),
  row('hava', 'numune-2', 'Nümunə hava', { workflow: 'in_review', filled: 45, assignee: ramil, updatedAt: '2026-12-23T10:50:00Z' }),
  row('poem', 'numune-3', 'Nümunə şeir', { filled: 80, missingRequired: ['text'], assignee: me, updatedAt: '2026-12-22T10:00:00Z', detail: { author: 'Nümunə aşıq', genre: 'qosma' } }),
  row('media', 'numune-4', 'Nümunə səs', { workflow: 'published', filled: 100, missingRequired: [], missingRecommended: [], assignee: me, updatedAt: '2026-12-22T01:00:00Z', detail: { mediaKind: 'audio', durationSec: 134 } }),
  row('place', 'numune-5', 'Nümunə kənd', { workflow: 'published', filled: 90, assignee: ramil, detail: { level: 'kend' }, tags: ['yoxla'] }),
  row('media', 'numune-6', 'Nümunə video', { filled: 40, detail: { mediaKind: 'video', youtube: true } }),
  row('media', 'numune-xeta', 'Nümunə itmiş fayl', { workflow: 'draft', detail: { mediaKind: 'video', fileError: 'the uploaded file is gone' } }),
  ...Array.from({ length: TOTAL - 7 }, (_, i) => row('publication', `nesr-${String(i + 1)}`, `Nümunə nəşr ${String(i + 1)}`)),
];
const counts = { ashiq: 51, hava: 35, poem: 195, publication: 342, media: 28, place: 138, news: 5, source: 484 };

async function stub(page: Page, fail = false) {
  const asked: string[] = [];
  await page.clock.setFixedTime(NOW);
  await page.route('**/api/v1/cms/**', async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname.replace('/api/v1', '');
    if (p === '/cms/session') return route.fulfill({ json: session });
    if (p === '/cms/dashboard') return route.fulfill({ json: dashboard });
    if (p === '/cms/board') return route.fulfill({ json: board() });
    if (p === '/cms/editors') return route.fulfill({ json: editors });
    if (p !== '/cms/items') return route.fulfill({ json: {} });
    asked.push(url.search);
    if (fail) return route.fulfill({ status: 500, json: { error: { code: 'internal', message: 'internal server error' } } });
    if (url.searchParams.get('q') === 'yoxdur') return route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 50, counts: {} } });
    const n = Number(url.searchParams.get('page'));
    const size = Number(url.searchParams.get('pageSize'));
    // Slow enough to see that the rows of the page before stay meanwhile.
    if (n > 1) await new Promise((r) => { setTimeout(r, 150); });
    const kind = url.searchParams.get('kind') as keyof typeof counts | null;
    const total = kind ? counts[kind] : TOTAL;
    return route.fulfill({ json: { items: all.slice((n - 1) * size, Math.min(n * size, total)), total, page: n, pageSize: size, counts } });
  });
  return asked;
}

for (const width of [1440, 1024, 768, 390]) {
  test(`the list at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    await stub(page);
    await page.goto('/cms/material');
    await expect(page.getByRole('link', { name: 'Nümunə aşıq' })).toBeVisible();
    await expect(page.locator('.cms-page-head p')).toHaveText('1\u00a0278 material');
    await expect(page.locator('.cms-list tbody tr').nth(2).locator('small')).toHaveText('Nümunə aşıq · qoşma · mətn yoxdur');
    await expect(page.locator('.cms-list tbody tr').nth(3).locator('small')).toHaveText('audio · 2:14');
    await expect(page.locator('.cms-list tbody tr').nth(6).locator('small')).toHaveText('video · xəta — faylı yenidən yükləyin');
    await expect(page.locator('.cms-list tbody tr').nth(0).locator('time')).toHaveText('12 dəq');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await axe(page);
    await shot(page, `c2-siyahi-${String(width)}`);
    await page.getByRole('button', { name: 'Mənbə', exact: true }).click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    const box = await menu.boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
    await axe(page);
    await shot(page, `c2-siyahi-filtr-${String(width)}`);
  });
}

const rows = (page: Page) => page.locator('.cms-list tbody tr');
const firstRow = (page: Page) => rows(page).first().getByRole('link');

for (const width of [1440, 390]) {
  test(`pages at ${String(width)}px: page 3, its address, the size, a filter starts anew`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const asked = await stub(page);
    await page.goto('/cms/material');
    const nav = page.getByRole('navigation', { name: 'Səhifələmə' });
    await expect(page.locator('.cms-paging p')).toHaveText('1–50 / 1\u00a0278');
    await expect(rows(page)).toHaveCount(50);
    expect(asked).toEqual(['?page=1&pageSize=50']);
    if (width > 767) {
      await expect(nav.locator('.n, .gap')).toHaveText(['1', '2', '3', '4', '5', '…', '26']);
      await nav.getByRole('button', { name: 'Səhifə 3', exact: true }).click();
    } else {
      await expect(nav.locator('.short')).toHaveText('1 / 26');
      await nav.getByRole('button', { name: 'Növbəti səhifə' }).click();
      await expect(nav.locator('.short')).toHaveText('2 / 26');
      await expect(page).toHaveURL(/page=2/);
      await nav.getByRole('button', { name: 'Növbəti səhifə' }).click();
    }
    await expect(page).toHaveURL(/\?page=3&size=50$/);
    await expect(page.locator('.cms-paging p')).toHaveText('101–150 / 1\u00a0278');
    await expect(firstRow(page)).toHaveText('Nümunə nəşr 94');
    await expect(rows(page).first()).toHaveAttribute('aria-rowindex', '102');
    // Read from the top of the list, and the keyboard goes on from there.
    const list = page.getByRole('region', { name: 'Materiallar' });
    await expect(list).toBeFocused();
    expect(Math.abs((await list.boundingBox())?.y ?? 999)).toBeLessThan(40);
    for (const b of await nav.getByRole('button').all()) {
      const box = await b.boundingBox();
      if (box) expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(36);
    }
    await axe(page);
    await page.locator('.cms-paging').scrollIntoViewIfNeeded();
    await shot(page, `c10-sehife-${String(width)}`);

    // The address is enough: a reload, another browser, Back.
    await page.reload();
    await expect(page.locator('.cms-paging p')).toHaveText('101–150 / 1\u00a0278');
    if (width > 767) await expect(nav.getByRole('button', { name: 'Səhifə 3', exact: true })).toHaveAttribute('aria-current', 'page');

    await page.getByRole('combobox', { name: 'Səhifədə' }).selectOption('25');
    await expect(page).toHaveURL(/\?size=25$/);
    await expect(rows(page)).toHaveCount(25);
    // The size is kept for this list.
    await page.goto('/cms/material');
    await expect(page.locator('.cms-paging p')).toHaveText('1–25 / 1\u00a0278');

    await nav.getByRole('button', { name: 'Növbəti səhifə' }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(firstRow(page)).toHaveText('Nümunə nəşr 19');
    await page.getByRole('button', { name: /^Şeirlər/ }).click();
    await expect(page).toHaveURL(/kind=poem/);
    expect(page.url()).not.toContain('page=');
    await expect(page.locator('.cms-paging p')).toHaveText('1–25 / 195');
    await nav.getByRole('button', { name: 'Növbəti səhifə' }).click();
    await expect(page.locator('.cms-paging p')).toHaveText('26–50 / 195');
    await page.goBack();
    await expect(page.locator('.cms-paging p')).toHaveText('1–25 / 195');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}

test('the head of the table stays in sight', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await stub(page);
  await page.goto('/cms/material');
  await expect(rows(page)).toHaveCount(50);
  await rows(page).nth(40).scrollIntoViewIfNeeded();
  const y = (await page.getByRole('columnheader', { name: 'Material' }).boundingBox())?.y ?? -1;
  expect(y).toBeGreaterThanOrEqual(0);
  expect(y).toBeLessThan(10);
});

test('a page that is no longer there gives the last one', async ({ page }) => {
  await stub(page);
  await page.goto('/cms/material?kind=news&page=9&size=25');
  await expect(page.locator('.cms-paging p')).toHaveText('1–5 / 5');
  expect(page.url()).not.toContain('page=');
  await expect(page.getByRole('navigation', { name: 'Səhifələmə' })).toHaveCount(0);
});

test('tabs, filters and search live in the address; Back returns', async ({ page }) => {
  const asked = await stub(page);
  await page.goto('/cms/material');
  await page.getByRole('button', { name: /^Şeirlər/ }).click();
  await expect(page).toHaveURL(/\?kind=poem$/);
  await expect(page.getByRole('button', { name: /^Şeirlər/ })).toHaveAttribute('aria-pressed', 'true');
  // By keyboard: open, arrows, Enter; the focus comes back to the button.
  const status = page.getByRole('button', { name: /^Status/ });
  await status.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitemradio', { name: 'Hamısı' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/workflow=in_edit/);
  await expect(status).toBeFocused();
  await expect(status).toContainText('Status: Redaktədə');
  await page.getByRole('searchbox').fill('Göyçə');
  await expect(page).toHaveURL(/q=G/);
  await expect.poll(() => decodeURIComponent(asked.at(-1) ?? '')).toBe('?page=1&pageSize=50&kind=poem&workflow=in_edit&q=Göyçə');
  await page.getByRole('button', { name: 'Filtrləri təmizlə' }).click();
  await expect(page).toHaveURL(/\?kind=poem$/);
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await page.goBack();
  await expect(page.getByRole('searchbox')).toHaveValue('Göyçə');
  await page.goForward();
  await expect(page.getByRole('searchbox')).toHaveValue('');
  // A filter chosen while the typed text still waits is not lost.
  await page.getByRole('searchbox').fill('saz');
  await page.getByRole('button', { name: /^Havalar/ }).click();
  await expect(page).toHaveURL(/kind=hava&q=saz|q=saz&kind=hava/);
  await page.getByRole('button', { name: /^Material/ }).click();
  await expect(page.getByRole('columnheader', { name: 'Material' })).toHaveAttribute('aria-sort', 'ascending');
  await page.getByRole('button', { name: /Daha 7 növ/ }).click();
  await expect(page.getByRole('button', { name: 'Mənbələr 484' })).toBeVisible();
});

test('nothing found and a failed request say what to do', async ({ page }) => {
  await stub(page);
  await page.goto('/cms/material?q=yoxdur');
  await expect(page.locator('.cms-nothing')).toContainText('Axtarışı qısaldın və ya filtrləri təmizləyin.');
  await page.unrouteAll();
  await stub(page, true);
  await page.goto('/cms/material');
  await expect(page.getByRole('alert')).toHaveText('Serverdə xəta baş verdi. Bir az sonra yenidən cəhd edin.');
});

// Ganjali 25.12: the poems of which only the title is known are found by
// the editors in one click; they are not on the site.
test('«mətnsiz» shows the poems that wait for a text', async ({ page }) => {
  const asked = await stub(page);
  await page.goto('/cms/material');
  const pill = page.getByRole('button', { name: 'mətnsiz' });
  await expect(page.getByRole('button', { name: /^Şeirlər/ })).toBeVisible();
  await expect(pill).toHaveCount(0);
  await page.getByRole('button', { name: /^Şeirlər/ }).click();
  await pill.click();
  await expect(page).toHaveURL(/kind=poem&text=none$/);
  await expect(pill).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => asked.at(-1)).toBe('?page=1&pageSize=50&kind=poem&text=none');
  await shot(page, 'c2-metnsiz-1280');
  await page.getByRole('button', { name: 'Filtrləri təmizlə' }).click();
  await expect(page).toHaveURL(/\?kind=poem$/);
  await expect(pill).toHaveAttribute('aria-pressed', 'false');
});
