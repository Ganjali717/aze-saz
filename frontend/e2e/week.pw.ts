import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { AshiqOfWeek, Home } from '../src/api/types';
import { axe, session, shot } from './cmsRows';
import { stub } from './cmsStub';
import { layoutAudit } from './layoutAudit';

// «Həftənin aşığı» (Ganjali 25.12). Who comes in which week is decided and
// tested on the server (service/week_test.go); here is what the visitor sees.
const photo = readFileSync(new URL('../../assets/geyim-sazla.webp', import.meta.url));
const stanza = 'Nümunə misra birinci,\nNümunə misra ikinci,\nNümunə misra üçüncü,\nNümunə misra dördüncü.';

/** Three seconds of silence that every browser can play. */
function silence() {
  const rate = 8000;
  const b = Buffer.alloc(44 + rate * 3, 128);
  b.write('RIFF', 0); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34);
  b.write('data', 36); b.writeUInt32LE(rate * 3, 40);
  return b;
}

async function open(page: Page, change: (w: AshiqOfWeek) => AshiqOfWeek | null = (w) => w, path = '/') {
  await page.route('**/hefte-*.webp', (r) => r.fulfill({ contentType: 'image/webp', body: photo }));
  await page.route('**/hefte.m4a', (r) => r.fulfill({ contentType: 'audio/wav', body: silence() }));
  await page.route('**/api/v1/home*', async (r) => {
    const res = await r.fetch();
    const home = (await res.json()) as Home;
    const ashiq = home.ashiqs[0];
    const week: AshiqOfWeek = {
      week: '2026-12-21',
      ashiq: { ...ashiq, displayName: 'Nümunə aşıq Ələsgər Göyçəli', birthYear: 1821, deathYear: 1926, image: { srcs: [{ url: '/hefte-480.webp', width: 480 }], alt: 'Nümunə foto' } as AshiqOfWeek['ashiq']['image'] },
      bio: 'Nümunə bioqrafiyanın birinci cümləsi. Aşığın harada doğulduğunu və kimdən dərs aldığını deyən ikinci cümlə. Yaradıcılığı haqqında üçüncü cümlə.',
      poem: { slug: 'numune-qosma-1', title: 'Nümunə qoşma', text: [stanza, stanza, stanza].join('\n\n'), whole: false },
      hava: home.havas[0] ?? null,
      recording: { title: 'Nümunə ifa', files: { audio: { url: '/hefte.m4a', mime: 'audio/mp4', durationSec: 180, peaks: Array.from({ length: 120 }, (_, i) => 0.2 + (i % 7) / 10) } } } as AshiqOfWeek['recording'],
    };
    await r.fulfill({ response: res, json: { ...home, ashiqOfWeek: change(week) } });
  });
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
}
const block = (page: Page) => page.locator('.week');

for (const width of [320, 390, 820, 1024, 1440, 1920]) {
  test(`home ${String(width)}: the ashiq of the week with a poem and a tune`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const week = block(page);
    await week.scrollIntoViewIfNeeded();
    await expect(week.getByRole('heading', { level: 2 })).toHaveText('Nümunə aşıq Ələsgər Göyçəli');
    await expect(week.getByText('1821–1926')).toBeVisible();
    await expect(week.getByRole('img', { name: 'Nümunə foto' })).toBeVisible();
    await expect.poll(() => week.getByRole('img', { name: 'Nümunə foto' }).evaluate((e: HTMLImageElement) => e.naturalWidth)).toBeGreaterThan(0);
    await expect(week.getByRole('link', { name: 'Ətraflı: Nümunə aşıq Ələsgər Göyçəli' })).toHaveAttribute('href', /^\/ashiq\//);
    await expect(week.getByRole('link', { name: 'Bütün şeirləri' })).toHaveAttribute('href', /^\/seirler\?/);
    await expect(week.getByRole('link', { name: 'Şeirin tam mətni' })).toHaveAttribute('href', '/seir/numune-qosma-1');
    expect(await layoutAudit(page)).toEqual([]);
    const { box, doc } = await week.evaluate((e) => ({ box: [e.scrollWidth, e.clientWidth], doc: [document.documentElement.scrollWidth, window.innerWidth] }));
    expect(await week.getByRole('heading', { level: 2 }).evaluate((e) => e.clientWidth)).toBeGreaterThan(230); // not squeezed by the photo
    expect(box[0]).toBeLessThanOrEqual(box[1] ?? 0);
    expect(doc[0]).toBeLessThanOrEqual(doc[1] ?? 0);
    await page.setViewportSize({ width, height: 2200 }); // the bars of the site stay off the picture
    await shot(page, `s26-hefte-${String(width)}`, week);
    // The rest of the page is checked in a11y.pw.ts.
    if (width === 390 || width === 1440) expect((await new AxeBuilder({ page }).include('.week').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([]);
  });
}

test('«Dinlə» opens our player and gives it the focus', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(page.locator('.week .player')).toHaveCount(0);
  await page.getByRole('button', { name: /^Dinlə: / }).click();
  await expect(page.locator('.week .player')).toBeVisible();
  await expect(page.locator('.week .pbtn')).toBeFocused();
  await expect(page.locator('.week .pbtn')).toHaveAccessibleName('Dayandır'); // it plays already
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 2200 });
    const wave = await page.locator('.week .wave').evaluate((e) => [e.scrollWidth, e.clientWidth]);
    expect(wave[0]).toBeLessThanOrEqual(wave[1] ?? 0);
  }
  await page.setViewportSize({ width: 390, height: 2200 });
  await shot(page, 's26-hefte-dinle', block(page));
  const right = await page.locator('.week .player').evaluate((e) => e.getBoundingClientRect().right);
  expect(right).toBeLessThanOrEqual(390 - 16);
  await axe(page);
});

test('nobody to show: no block and no empty place', async ({ page }) => {
  await open(page, () => null);
  await expect(page.locator('#home-havas')).toBeVisible();
  await expect(block(page)).toHaveCount(0);
  await expect(page.getByText('Həftənin aşığı')).toHaveCount(0);
});

test('without a poem, a tune or a recording their places are gone too', async ({ page }) => {
  await open(page, (w) => ({ ...w, poem: null, hava: null, recording: null }));
  await expect(block(page).getByRole('heading')).toHaveCount(1);
  await expect(block(page).getByRole('button')).toHaveCount(0);
  await expect(page.locator('.week-hava, .week-poem')).toHaveCount(0);
});

for (const [path, title] of [['/?lang=en', 'Ashiq of the week'], ['/?lang=ru', 'Ашуг недели']] as const) {
  test(`${path}: the words of the block`, async ({ page }) => {
    await open(page, undefined, path);
    await expect(page.locator('.week-who > .eyebrow')).toHaveText(title);
    await expect(page.locator('.week .verse')).toHaveAttribute('lang', 'az');
  });
}

for (const width of [390, 1440]) {
  test(`cms ${String(width)}: a week is given to an ashiq and given back`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await stub(page);
    await page.route('**/api/v1/cms/auth/session', (r) => r.fulfill({ json: session }));
    const sent: unknown[] = [];
    page.on('request', (r) => { if (r.method() === 'PUT') sent.push([new URL(r.url()).pathname.replace('/api/v1/cms/', ''), r.postDataJSON()]); });
    await page.goto('/cms/ayarlar');
    const card = page.locator('section[aria-labelledby="a-hefte"]');
    await expect(card.getByRole('listitem').filter({ hasText: 'Nümunə aşıq 2' }).getByText('təhkim edilib')).toBeVisible();
    await card.getByRole('button', { name: /^Avtomatik/ }).click();
    await expect.poll(() => sent).toEqual([['ashiq-week/2026-12-28', { ashiqId: '' }]]);
    await card.getByRole('button', { name: /^Aşığı seç/ }).first().click();
    await card.getByRole('option').first().click();
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1]).toEqual(['ashiq-week/2026-12-21', { ashiqId: 'numune-2' }]);
    await axe(page);
    await shot(page, `s26-hefte-cms-${String(width)}`, card);
  });
}
