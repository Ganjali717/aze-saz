import { expect, test } from '@playwright/test';
import { axe, shot } from './cmsRows';
import { stub } from './cmsStub';

for (const width of [1440, 390]) {
  test(`page builder ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await stub(page);
    await page.goto('/cms/sehifeler/s/fond');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fond haqqında');
    await expect(page.getByRole('status').filter({ hasText: 'dərc olunmamış' })).toHaveText('4 dərc olunmamış dəyişiklik');
    await page.getByRole('button', { name: /^Böyük başlıq/ }).click();
    await expect(page.getByLabel('Başlıq *')).toHaveCount(2); // the page's and the block's
    // The page itself, drawn by the site's own components.
    const frame = page.frameLocator('iframe');
    await expect(frame.getByRole('heading', { level: 1 })).toHaveText('Sazın yaddaşı');
    await expect(frame.getByText('Söz sazla yaşayır')).toBeVisible();
    await expect(frame.getByText('Elan')).toHaveCount(0); // hidden
    await axe(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.evaluate(() => { window.scrollTo({ top: 0, behavior: 'instant' }); });
    await shot(page, `c6-qurucu-${String(width)}`);
  });

  test(`theme ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1130 });
    await stub(page);
    await page.goto('/cms/tema');
    await expect(page.getByText('Kontrast yoxlanışı: hamısı AA')).toBeVisible();
    const hero = page.frameLocator('iframe').locator('.hero');
    await expect(hero).toHaveCSS('background-color', 'rgb(22, 33, 31)');
    await page.getByRole('button', { name: 'Nar', exact: true }).click();
    await expect(hero).toHaveCSS('background-color', 'rgb(42, 21, 19)');
    await axe(page);
    // A colour nobody can read is named and not published.
    await page.getByRole('textbox', { name: 'Mətn: rəngin kodu', exact: true }).fill('#d0c8b8');
    await expect(page.getByText(/⚠ «Mətn» \/ «Fon»/)).toBeVisible();
    await page.getByRole('button', { name: 'Dərc et' }).click();
    await expect(page.getByText('Oxunmayan rənglərlə dərc etmək olmaz')).toBeVisible();
    await page.getByRole('button', { name: 'Göyçə (cari)' }).click();
    await page.evaluate(() => { window.scrollTo({ top: 0, behavior: 'instant' }); });
    await shot(page, `c6-tema-${String(width)}`);
  });

  test(`menus ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await stub(page);
    await page.goto('/cms/menyu');
    await page.getByRole('button', { name: /^Havalar/ }).click();
    await expect(page.getByRole('heading', { name: 'Seçilmiş bənd: Havalar' })).toBeVisible();
    await axe(page);
    await shot(page, `c6-menyu-${String(width)}`);
  });
}

test('blocks are moved by the keyboard and by the mouse, and saved by themselves', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await stub(page);
  await page.goto('/cms/sehifeler/s/fond');
  const names = () => page.locator('.cms-block-name b').allTextContents();
  await expect.poll(names).toEqual(['Böyük başlıq', 'Sitat', 'Qalereya', 'Elan zolağı']);
  let sent = page.waitForRequest((r) => r.method() === 'PUT' && r.url().includes('/cms/site/'));
  await page.getByRole('button', { name: 'Yerini dəyiş: Sitat' }).focus();
  await page.keyboard.press('Space');
  await expect(page.locator('li.dragging')).toHaveCount(1);
  // The library listens to the arrows a moment after the row is taken.
  await expect(async () => {
    await page.keyboard.press('ArrowUp');
    await expect(page.getByText('Sitat: 1 / 4')).toBeAttached({ timeout: 500 });
  }).toPass();
  await page.keyboard.press('Space');
  await expect.poll(names).toEqual(['Sitat', 'Böyük başlıq', 'Qalereya', 'Elan zolağı']);
  const body = (await sent).postDataJSON() as { rev: number; value: { blocks: { id: string }[] } };
  expect(body.rev).toBe(2);
  expect(body.value.blocks.map((b) => b.id)).toEqual(['b', 'a', 'c', 'd']);

  sent = page.waitForRequest((r) => r.method() === 'PUT' && r.url().includes('/cms/site/'));
  const from = await page.getByRole('button', { name: 'Yerini dəyiş: Qalereya' }).boundingBox();
  const to = await page.getByRole('button', { name: 'Yerini dəyiş: Sitat' }).boundingBox();
  if (!from || !to) throw new Error('no handles');
  await page.mouse.move(from.x + 20, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(to.x + 20, to.y + 10, { steps: 12 });
  await page.mouse.up();
  await expect.poll(names).toEqual(['Qalereya', 'Sitat', 'Böyük başlıq', 'Elan zolağı']);
  // The next save goes on from the state the first one made.
  expect(((await sent).postDataJSON() as { rev: number }).rev).toBe(9);
});

test('an empty block is not published', async ({ page }) => {
  await stub(page);
  await page.goto('/cms/sehifeler/s/fond');
  let published = false;
  page.on('request', (r) => { published ||= r.url().endsWith('/publish'); });
  await page.getByRole('button', { name: 'Dərc et' }).click();
  await expect(page.getByText('Qalereya: dərcdən əvvəl bu bloku doldurun')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Qalereya', level: 2 })).toBeVisible();
  expect(published).toBe(false);
});
