import { readFileSync } from 'node:fs';
import { expect, test, type Page, type Route } from '@playwright/test';
import { axe, shot } from './cmsRows';

// The reader of books on the site (the client's notes of 25.12). The file is
// the sample of the Go tests: 12 pages, «İsgəndərin» on 4 and 9.
const file = readFileSync(new URL('../../backend/cmd/api/testdata/kitab.pdf', import.meta.url));
const SLUG = 'asiq-seneti-ve-musiqi-enenesi-numune';

async function book(page: Page, download: boolean, more?: (r: Route) => Promise<void> | undefined) {
  const asked = { whole: 0, parts: 0 };
  await page.route(`**/api/v1/publications/${SLUG}`, async (r) => {
    const res = await r.fetch();
    return r.fulfill({ response: res, json: { ...((await res.json()) as object), pdf: { bytes: 26 * 1024 * 1024, download } } });
  });
  await page.route(`**/api/v1/publications/${SLUG}/pdf`, (r) => {
    const own = more?.(r);
    if (own) return own;
    const m = /^bytes=(\d+)-(\d*)$/.exec(r.request().headers()['range'] || '');
    const headers = { 'Content-Type': 'application/pdf', 'Accept-Ranges': 'bytes' };
    if (!m) { asked.whole++; return r.fulfill({ body: file, headers: { ...headers, 'Content-Length': String(file.length) } }); }
    asked.parts++;
    const [from, to] = [Number(m[1]), m[2] ? Math.min(Number(m[2]), file.length - 1) : file.length - 1];
    return r.fulfill({ status: 206, body: file.subarray(from, to + 1), headers: { ...headers, 'Content-Range': `bytes ${String(from)}-${String(to)}/${String(file.length)}` } });
  });
  return asked;
}
const sheet = (page: Page) => page.getByRole('group', { name: 'Kitabın səhifəsi' });
const ready = async (page: Page, n: number) => {
  await expect(page.locator('.pdf-page')).toHaveAttribute('aria-busy', 'false');
  await expect(page.getByRole('document', { name: `Səhifə ${String(n)}, cəmi 12` })).toBeVisible();
};
// Not a white sheet: the picture has dark points.
const drawn = (page: Page) => page.locator('.pdf-page canvas').evaluate((c: HTMLCanvasElement) => {
  const d = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data ?? new Uint8ClampedArray();
  let dark = 0;
  for (let i = 0; i < d.length; i += 4) if ((d[i] ?? 255) < 120) dark++;
  return dark;
});

for (const width of [1440, 390, 320]) {
  test(`read a book at ${String(width)}px`, async ({ page }) => {
    const bad: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') bad.push(m.text()); });
    page.on('pageerror', (e) => bad.push(e.message));
    const heavy: string[] = [];
    page.on('request', (r) => { if (/pdf\.(min|worker)/.test(r.url())) heavy.push(r.url()); });
    await page.setViewportSize({ width, height: 900 });
    await book(page, true);
    await page.goto(`/kitabxana/${SLUG}`);
    await page.waitForLoadState('networkidle');
    expect(heavy).toEqual([]); // pdf.js comes with the reader only
    await expect(page.getByRole('link', { name: /^Yüklə · PDF, 26/ })).toHaveAttribute('href', `/api/v1/publications/${SLUG}/pdf?download=1`);
    await page.getByRole('link', { name: /^Oxu:/ }).click();
    await expect(page).toHaveURL(new RegExp(`/kitabxana/${SLUG}/oxu$`));
    await ready(page, 1);
    expect(await drawn(page)).toBeGreaterThan(200);

    // Turning: buttons, keys, a number; the page is in the address.
    await page.getByRole('button', { name: 'Növbəti səhifə' }).click();
    await ready(page, 2);
    await expect(page).toHaveURL(/sehife=2$/);
    await page.getByRole('button', { name: 'Əvvəlki səhifə' }).click();
    await ready(page, 1);
    await expect(page).toHaveURL(/\/oxu$/);
    await page.getByRole('button', { name: 'Növbəti səhifə' }).click();
    await ready(page, 2);
    await sheet(page).focus();
    await page.keyboard.press('ArrowRight');
    await ready(page, 3);
    const at = page.getByLabel('Səhifə nömrəsi');
    await at.fill('99');
    await at.press('Enter');
    await ready(page, 12);
    await expect(page.getByRole('button', { name: 'Növbəti səhifə' })).toBeDisabled();
    await page.reload();
    await ready(page, 12);

    // Larger and back; the page itself never becomes wider than the screen.
    const w = () => page.locator('.pdf-page').evaluate((x) => x.clientWidth);
    const before = await w();
    await page.getByRole('button', { name: 'Böyüt' }).click();
    await expect.poll(w).toBeGreaterThan(before * 1.2);
    await ready(page, 12);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Kiçilt' }).click();
    await ready(page, 12);

    // Search by the rules of the site, from page to page.
    await page.getByRole('button', { name: 'Mətndə axtar', exact: true }).click();
    await page.getByRole('searchbox', { name: 'Mətndə axtar' }).fill('ISGENDERIN');
    await page.getByRole('button', { name: 'Tap', exact: true }).click();
    await expect(page.locator('.reader-find p')).toHaveText(/ \/ 2$/);
    await ready(page, 4);
    await expect(page.locator('.pdf-text mark.now')).toHaveText('İsgəndərin');
    await page.getByRole('button', { name: 'Növbəti tapıntı' }).click();
    await ready(page, 9);
    await expect(page.locator('.pdf-text mark.now')).toHaveText('İsgəndərin');
    await axe(page);
    await shot(page, `s33-oxu-${String(width)}`);
    await page.getByRole('searchbox', { name: 'Mətndə axtar' }).fill('bele soz yoxdur');
    await page.keyboard.press('Enter');
    await expect(page.locator('.reader-find p')).toHaveText('Tapılmadı');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('searchbox', { name: 'Mətndə axtar' })).toHaveCount(0);
    await expect(page.locator('.pdf-text mark')).toHaveCount(0);

    await page.getByRole('button', { name: 'Tam ekran', exact: true }).click();
    await expect(page.locator('.reader--full')).toBeVisible();
    await ready(page, 9);
    await shot(page, `s33-oxu-tam-${String(width)}`);
    await page.getByRole('button', { name: 'Tam ekrandan çıx' }).click();
    await expect(page.locator('.reader--full')).toHaveCount(0);
    for (const b of await page.locator('.reader-btn').all()) expect((await b.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    expect(bad).toEqual([]);
  });
}

test('a finger turns the page', async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await c.newPage();
  await book(page, true);
  await page.goto(`/kitabxana/${SLUG}/oxu`);
  await ready(page, 1);
  const cdp = await c.newCDPSession(page);
  const swipe = async (from: number, to: number) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from, y: 600 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: (from + to) / 2, y: 602 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: to, y: 604 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await swipe(320, 80);
  await ready(page, 2);
  await swipe(80, 320);
  await ready(page, 1);
  await c.close();
});

test('without the right to take it away there is no «Yüklə»; without a file no «Oxu»', async ({ page }) => {
  await book(page, false);
  await page.goto(`/kitabxana/${SLUG}`);
  await expect(page.getByRole('link', { name: /^Oxu:/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Yüklə/ })).toHaveCount(0);
  await page.goto(`/kitabxana/${SLUG}/oxu`);
  await ready(page, 1);
  await expect(page.getByRole('link', { name: /Yüklə/ })).toHaveCount(0);
  await page.unrouteAll();
  await page.goto(`/kitabxana/${SLUG}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Oxu:/ })).toHaveCount(0);
  await page.goto(`/kitabxana/${SLUG}/oxu`);
  await expect(page.getByText('Tam mətn saytda yoxdur')).toBeVisible();
});

test('the rights went away, and a server that fails: words and a second try', async ({ page }) => {
  let answer = 404;
  await book(page, true, (r) => (answer ? r.fulfill({ status: answer, json: { error: { code: 'x', message: 'x' } } }) : undefined));
  await page.goto(`/kitabxana/${SLUG}/oxu`);
  await expect(page.getByText('Tam mətn saytda yoxdur')).toBeVisible();
  answer = 500;
  await page.reload();
  const again = page.getByRole('button', { name: 'Yenidən cəhd et' });
  await expect(again).toBeVisible();
  answer = 0;
  await again.click();
  await ready(page, 1);
});

test('the page of an ashiq: written and written about, the first ones and more', async ({ page }) => {
  const pub = (i: number, relation: string, more: object = {}) => ({
    id: `p${String(i)}`, slug: `p${String(i)}`, title: `Yazı ${String(i)}`, type: 'meqale', authors: ['A. Müəllif'], year: 1990, field: null, relation, sourceStatus: 'confirmed', rights: 'open', isSample: false, updatedAt: '2026-12-25T00:00:00Z', ...more,
  });
  const items = [pub(0, 'author_of', { pdf: { bytes: 1000, download: false } }), ...Array.from({ length: 200 }, (_, i) => pub(i + 1, 'about'))];
  await page.route('**/api/v1/ashiqs/numune-asiq-1', async (r) => {
    const res = await r.fetch();
    const a = (await res.json()) as { counts: object };
    return r.fulfill({ response: res, json: { ...a, counts: { ...a.counts, publications: items.length } } });
  });
  await page.route('**/api/v1/ashiqs/numune-asiq-1/publications', (r) => r.fulfill({ json: { items, total: items.length, facets: {}, nextCursor: null } }));
  await page.goto('/ashiq/numune-asiq-1');
  const part = page.locator('#nesrler');
  await expect(part.getByRole('heading', { name: 'Kitablar və məqalələr' })).toBeVisible();
  await expect(part.getByRole('region', { name: 'Müəllifi olduğu' }).getByRole('link', { name: 'Oxu: Yazı 0' })).toHaveAttribute('href', '/kitabxana/p0/oxu');
  const about = part.getByRole('region', { name: 'Haqqında' }).locator('.book-row');
  await expect(about).toHaveCount(6);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(9000); // was 74 400 (QA #228)
  // The badge at the end of the row, the button is its own target.
  const row = part.locator('.book-row').first();
  const [r, end] = [await row.boundingBox(), await row.locator('.book-end').boundingBox()];
  expect((r?.x ?? 0) + (r?.width ?? 0) - ((end?.x ?? 0) + (end?.width ?? 0))).toBeLessThan(40);
  await axe(page);
  await part.scrollIntoViewIfNeeded();
  await part.getByRole('heading', { name: 'Kitablar və məqalələr' }).evaluate((x) => { x.scrollIntoView(); });
  await shot(page, 's33-asiq-kitablar-1440');
  await part.getByRole('button', { name: 'Daha 24 yazı göstər' }).click();
  await expect(about).toHaveCount(30);
  await expect(about.nth(6).getByRole('link', { name: 'Yazı 7' })).toBeFocused();
});

test('the library: books, articles, and its place in the menu', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Əsas menyu' });
  await nav.getByRole('link', { name: 'Elmi irs' }).hover();
  await nav.getByRole('link', { name: /^Kitablar və məqalələr/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Kitablar və məqalələr');
  const asked = page.waitForRequest(/\/publications\?.*group=kitablar/);
  await page.getByRole('button', { name: 'Kitablar', exact: true }).click();
  await asked;
  await expect(page).toHaveURL(/group=kitablar/);
  await shot(page, 's33-kitabxana-1440');
});
