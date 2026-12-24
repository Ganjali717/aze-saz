import { expect, test, type Page } from '@playwright/test';
import { axe, board, dashboard, editors, session, shot } from './cmsRows';

// «Nə əlavə edirik?» after mockup A02: a type or files, a draft for each.
async function stub(page: Page, role = 'super_admin') {
  const names: string[] = [];
  let busy = 0;
  let most = 0;
  await page.route('**/api/v1/cms/**', async (route) => {
    const p = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (p === '/cms/session') return route.fulfill({ json: { user: { ...session.user, role } } });
    if (p === '/cms/dashboard') return route.fulfill({ json: dashboard });
    if (p === '/cms/board') return route.fulfill({ json: board() });
    if (p === '/cms/editors') return route.fulfill({ json: editors });
    if (p.endsWith('/job')) return route.fulfill({ json: { job: { status: p.includes('m2') ? 'failed' : 'ready', updatedAt: '' }, files: [] } });
    if (p !== '/cms/media/drop') return route.fulfill({ json: { items: [], nextCursor: null, counts: {} } });
    most = Math.max(most, ++busy);
    const name = /filename="([^"]+)"/.exec(route.request().postDataBuffer()?.toString('utf8') ?? '')?.[1] ?? '';
    names.push(name);
    await new Promise((r) => setTimeout(r, 100));
    busy--;
    if (name === 'proqram.mp3') return route.fulfill({ status: 422, json: { error: { code: 'invalid', message: 'file: this type is not allowed' } } });
    return route.fulfill({ status: 201, json: { kind: 'media', id: `m${String(names.length)}` } });
  });
  return { names, most: () => most };
}
const file = (name: string, mimeType: string) => ({ name, mimeType, buffer: Buffer.from('x') });

for (const width of [1440, 768, 390]) {
  test(`types and the file zone at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    await stub(page);
    await page.goto('/cms/material');
    await page.getByRole('link', { name: '+ Yeni material' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nə əlavə edirik?');
    await expect(page.locator('.cms-card')).toHaveCount(14);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await axe(page);
    await shot(page, `c2-yeni-${String(width)}`);
    await page.locator('.cms-card', { hasText: 'Şeir' }).click();
    await expect(page).toHaveURL(/\/cms\/yeni\/poem$/);
  });
}

test('several files: one by one, a draft for each, a refused one does not stop the rest', async ({ page }) => {
  const seen = await stub(page);
  await page.goto('/cms/yeni');
  const zone = page.locator('.cms-drop');
  await zone.locator('input[type=file]').setInputFiles([file('saz.mp3', 'audio/mpeg'), file('xarab.mp4', 'video/mp4'), file('proqram.mp3', 'audio/mpeg'), file('kitab.pdf', 'application/pdf'), file('a.exe', 'application/x-msdownload')]);
  await expect(zone.getByRole('alert')).toContainText('«a.exe»: bu fayl növü qəbul olunmur');
  const chips = zone.getByRole('listitem');
  await expect(chips).toHaveCount(4);
  await expect(chips.nth(0)).toContainText('hazırdır', { timeout: 10_000 });
  await expect(chips.nth(1)).toContainText('xəta: fayl emal olunmadı');
  await expect(chips.nth(2)).toContainText('xəta: Bu fayl növü qəbul olunmur. Audio, video, şəkil və ya PDF seçin.');
  await expect(chips.nth(3)).toContainText('hazırdır');
  await expect(zone).toContainText('3 qaralama yaradıldı.');
  expect(seen.names).toEqual(['saz.mp3', 'xarab.mp4', 'proqram.mp3', 'kitab.pdf']);
  expect(seen.most()).toBe(1);
  await axe(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await zone.scrollIntoViewIfNeeded();
  await shot(page, 'c2-yeni-fayllar-1440');
  await expect(chips.nth(0).getByRole('link', { name: 'saz.mp3' })).toHaveAttribute('href', '/cms/material/media/m1');
  await zone.getByRole('link', { name: 'Siyahıda aç' }).click();
  await expect(page).toHaveURL(/kind=media&workflow=draft$/);
});

test('Ctrl K «fayl yüklə» leads to the zone; an archivist sees media only', async ({ page }) => {
  await stub(page, 'media_archivist');
  await page.goto('/cms/panel');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.getByRole('dialog').getByRole('combobox').fill('fayl yukle');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/cms\/yeni#fayl$/);
  await expect(page.locator('.cms-drop input[type=file]')).toBeFocused();
  await expect(page.locator('.cms-card')).toHaveCount(1);
});

for (const width of [1440, 390]) {
  test(`an unfinished large upload at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await stub(page);
    const part = 50 * 2 ** 20;
    await page.route('**/api/v1/cms/uploads', (route) => route.fulfill({ json: { items: [
      { id: 'u1', name: 'Aşıq məclisi, Göyçə 1983, birinci hissə.mp4', size: 20 * part, modified: 1, partSize: part, parts: 20, done: [1, 2, 3, 4, 5] },
      { id: 'u2', mediaId: 'media-x', name: 'başqa.mp4', size: 2 * part, modified: 1, partSize: part, parts: 2, done: [] },
    ] } }));
    await page.goto('/cms/yeni');
    const box = page.getByRole('region', { name: 'Yarımçıq yükləmələr' });
    await expect(box.getByRole('listitem')).toHaveCount(1); // the other belongs to its item
    await expect(box).toContainText('25% yüklənib');
    await box.scrollIntoViewIfNeeded();
    await axe(page);
    await shot(page, `c5-yarimciq-${String(width)}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}
