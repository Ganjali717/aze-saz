import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { shot } from './cmsRows';

// The map of Göyçə (EM 24.12): our own data only, names that never lie over
// one another nor are cut, the card of a village, the list for the keyboard.
test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], executablePath: process.env.PW_CHROMIUM } });

interface Village { slug: string; name: string; today: string | null; lat: number | null; lon: number | null; ashiqs: number }
const { villages } = JSON.parse(readFileSync(new URL('./fixtures/villages.json', import.meta.url), 'utf8')) as { villages: Village[] };
const editorial = { sourceStatus: 'confirmed', sourceNote: null, isSample: false, needsText: false, image: null, sources: [] };
const mahal = { id: 'p-goyce', slug: 'goyce', name: 'Göyçə' };
const place = (v: Omit<Village, 'ashiqs'>) => ({
  ...editorial, id: `p-${v.slug}`, slug: v.slug, name: v.name, historicalName: v.name, modernName: v.today, level: 'kend', parentId: mahal.id,
  mapX: null, mapY: null, altNames: [], lat: v.lat, lon: v.lon, chain: [{ slug: v.slug, name: v.name }, mahal],
});
const nowhere = { today: null, lat: null, lon: null };
const list = (items: unknown[], facets = {}) => ({ items, total: items.length, facets, nextCursor: null });
const ashiqs = villages.flatMap((v) =>
  Array.from({ length: v.ashiqs }, (_, i) => ({
    ...editorial, id: `a-${v.slug}-${String(i)}`, slug: `${v.slug}-${String(i)}`, name: `Aşıq ${v.name} ${String(i + 1)}`, displayName: `Aşıq ${v.name} ${String(i + 1)}`,
    role: 'ustad', period: i === 0 ? 'XIX əsr' : 'XX əsr', genres: [], glyph: 'A', places: [{ slug: v.slug, name: v.name }, mahal],
  })),
);

async function open(page: Page, path: string) {
  const bad: string[] = [];
  const hosts = new Set<string>();
  page.on('console', (m) => { if (m.type() === 'error') bad.push(m.text()); });
  page.on('pageerror', (e) => bad.push(e.message));
  page.on('request', (r) => { if (r.url().startsWith('http')) hosts.add(new URL(r.url()).host); });
  const all = [{ ...place({ slug: 'goyce', name: 'Göyçə', ...nowhere }), level: 'mahal', parentId: null }, ...villages.map(place), place({ slug: 'yersiz', name: 'Yersiz kənd', ...nowhere })];
  await page.route('**/api/v1/places?*', (r) => r.fulfill({ json: list(all) }));
  await page.route('**/api/v1/places/agkilse', (r) => r.fulfill({ json: { ...all.find((p) => p.slug === 'agkilse'), children: [], ashiqs: [] } }));
  await page.route('**/api/v1/ashiqs?*', (r) => r.fulfill({ json: list(ashiqs, { place: villages.filter((v) => v.ashiqs).map((v) => ({ value: v.slug, count: v.ashiqs })) }) }));
  await page.goto(path);
  return { bad, hosts };
}
const map = (page: Page) => page.locator('.goyce-map');
const ready = async (page: Page) => {
  await map(page).scrollIntoViewIfNeeded();
  await expect(map(page)).toHaveAttribute('data-state', 'open', { timeout: 30_000 });
  await page.waitForTimeout(700);
};

/** The camera has come and the names are placed: nothing moves any more. */
async function still(page: Page) {
  const at = () => map(page).evaluate((el) => [...el.querySelectorAll<HTMLElement>('li[data-id]')].map((e) => { const r = e.getBoundingClientRect(); return `${e.dataset.id ?? ''} ${e.dataset.side ?? ''} ${getComputedStyle(e).visibility} ${r.x.toFixed(1)} ${r.y.toFixed(1)}`; }).join('|'));
  await expect.poll(async () => {
    const a = await at();
    await page.waitForTimeout(300);
    return a === await at();
  }, { timeout: 15_000 }).toBe(true);
}

/** Every name and floating part that is seen now, inside the map and apart. */
async function apart(page: Page) {
  await still(page);
  const { frame, boxes, bare } = await map(page).evaluate((el) => {
    const f = el.getBoundingClientRect();
    const box = (e: Element) => { const r = e.getBoundingClientRect(); return { n: e.textContent || '', x: r.x - f.x, y: r.y - f.y, r: r.right - f.x, b: r.bottom - f.y }; };
    const li = [...el.querySelectorAll<HTMLElement>('li[data-id]')].filter((e) => getComputedStyle(e).visibility === 'visible');
    return {
      frame: { w: f.width, h: f.height },
      bare: li.filter((e) => !e.dataset.side || !e.querySelector('[data-name]')?.textContent).length,
      boxes: [...li.map((e) => box(e.querySelector('[data-name]') ?? e)), ...[...(el.parentElement?.querySelectorAll('[data-over]') ?? [])].map(box).filter((b) => b.y < f.height)],
    };
  });
  expect(bare, 'a point without a name').toBe(0);
  for (const b of boxes) {
    expect(b.x, b.n).toBeGreaterThanOrEqual(-1);
    expect(b.y, b.n).toBeGreaterThanOrEqual(-1);
    expect(b.r, b.n).toBeLessThanOrEqual(frame.w + 1);
    expect(b.b, b.n).toBeLessThanOrEqual(frame.h + 1);
  }
  boxes.forEach((a, i) => { boxes.slice(i + 1).forEach((b) => { expect(a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b, `${a.n} × ${b.n}`).toBe(false); }); });
  return boxes.length;
}

for (const width of [1440, 390]) {
  test(`the map ${String(width)}: loads when seen, a village opens its card and page`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 900 });
    const files: string[] = [];
    page.on('request', (r) => files.push(r.url()));
    const { bad, hosts } = await open(page, '/');
    await page.waitForLoadState('networkidle');
    expect(files.filter((f) => /contours|relief|maplibre/.test(f)), 'nothing before it is seen').toEqual([]);
    await ready(page);
    expect(files.some((f) => /relief/.test(f))).toBe(true);
    expect(files.filter((f) => /contours/.test(f)), 'contours only when closer').toEqual([]);
    await expect(page.getByRole('link', { name: '© OpenStreetMap contributors' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Ağkilsə/ })).toBeVisible();
    expect(await apart(page)).toBeGreaterThan(5);
    await page.mouse.move(2, 2);
    await shot(page, `s13-map-home-${String(width)}`);

    await page.getByRole('button', { name: /^Noradüz/ }).click();
    const card = page.locator('.goyce-map-card');
    await expect(card).toContainText('Noradüz');
    await expect(card).toContainText('indi: Noratus · 1 aşıq');
    // Closer, step by step: names are apart at every zoom.
    for (let i = 0; i < 4; i++) {
      await page.getByRole('button', { name: 'Yaxınlaşdır' }).click();
      await page.waitForTimeout(800);
      await apart(page);
    }
    await expect.poll(() => files.filter((f) => /contours/.test(f)).length).toBe(1);
    await page.getByRole('button', { name: 'Bütün xəritə' }).click();
    await page.waitForTimeout(900);
    await expect(page.getByRole('button', { name: /^Noradüz/ })).toBeVisible();
    await card.getByRole('link').click();
    await expect(page).toHaveURL(/\/yer\/noraduz$/);
    expect([...hosts], 'only our own server').toEqual(['localhost:4173']);
    expect(bad.filter((b) => !b.includes('404'))).toEqual([]);
  });

  test(`the section ${String(width)}: the list for the keyboard, the filters`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 900 });
    const { bad } = await open(page, '/goyce');
    await ready(page);
    await shot(page, `s13-map-goyce-${String(width)}`);
    const rows = page.getByRole('list', { name: 'Kəndlər' });
    await expect(rows.getByRole('link').first()).toHaveText('Ağkilsə');
    await expect(rows.getByRole('link', { name: /Yersiz kənd/ })).toContainText('xəritədə yeri qeyd olunmayıb');
    await expect(map(page).getByRole('button', { name: /Yersiz/ })).toHaveCount(0);

    await rows.getByRole('link', { name: 'Daşkənd', exact: true }).focus();
    await expect(page.locator('.goyce-map-card')).toContainText('Daşkənd');
    await expect(page.getByRole('button', { name: /^Daşkənd/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: /^Daşkənd/ })).toBeVisible();

    await page.getByRole('combobox', { name: 'Dövr' }).selectOption('XX əsr');
    await expect(rows.getByRole('link')).toHaveText(['Ağkilsə', 'Daşkənd']);
    await expect(map(page).locator('li[data-id]:not([data-id^="~"])')).toHaveCount(2);
    await page.getByRole('combobox', { name: 'Aşıq' }).selectOption({ label: 'Aşıq Daşkənd 2' });
    await expect(rows.getByRole('link')).toHaveText(['Daşkənd']);
    await page.getByRole('combobox', { name: 'Dövr' }).selectOption('');
    await apart(page);

    const { violations } = await new AxeBuilder({ page }).include('.village-map').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(' ')).join()}`)).toEqual([]);
    expect(bad).toEqual([]);
  });
}

test('the page of a village opens on it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, '/yer/agkilse');
  await ready(page);
  await expect(map(page).getByRole('button', { name: /^Ağkilsə/ })).toHaveAttribute('aria-pressed', 'true');
  // Too close to Ağkilsə to be named on the whole map, and named here.
  await expect(map(page).getByRole('button', { name: /^Zod/ })).toBeVisible();
  await apart(page);
  await shot(page, 's13-map-kend-1440');
});

for (const mode of ['contrast', 'dark']) {
  test(`vision mode ${mode}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript((x) => { localStorage.setItem('gorme', JSON.stringify({ colour: x })); }, mode);
    await open(page, '/goyce');
    await ready(page);
    await shot(page, `s13-map-${mode}`);
    const { violations } = await new AxeBuilder({ page }).include('.goyce-map-box').withRules([mode === 'contrast' ? 'color-contrast-enhanced' : 'color-contrast']).analyze();
    expect(violations.flatMap((v) => v.nodes.map((n) => n.target.join(' ')))).toEqual([]);
  });
}

test('without WebGL the villages are listed', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(Reflect.get(HTMLCanvasElement.prototype, 'getContext'), {
      apply: (f, el, args: [string]) => (args[0].startsWith('webgl') ? null : Reflect.apply(f, el, args) as unknown),
    });
  });
  await open(page, '/');
  await page.locator('.goyce-map-box').scrollIntoViewIfNeeded();
  await expect(page.getByText('Bu cihazda xəritə açılmır.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ağkilsə' })).toBeVisible();
});
