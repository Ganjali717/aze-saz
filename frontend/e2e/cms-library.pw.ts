import { expect, test } from '@playwright/test';
import { axe, shot } from './cmsRows';
import { stub } from './cmsStub';

for (const width of [1440, 390]) {
  test(`media library ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await stub(page);
    await page.goto('/cms/media');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Media kitabxanası');
    const tile = (name: string) => page.getByRole('listitem').filter({ has: page.getByRole('checkbox', { name: `Seç: ${name}` }) });
    await expect(tile('elesger-portret.jpg')).toContainText('Yoxlanılır (antivirus)');
    await expect(tile('Kitab.pdf')).toContainText('faylı yenidən yükləyin');
    await expect(tile('saz-sesi.ogg')).toContainText('2:14');
    await axe(page);
    await tile('elesger-portret.jpg').getByRole('button').click();
    const file = page.getByRole('complementary', { name: 'Seçilmiş fayl' });
    await expect(file).toContainText('İstifadə olunur — 2 yerdə');
    await expect(file.getByRole('link', { name: 'Nümunə xəbər' })).toBeVisible();
    await axe(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.evaluate(() => { window.scrollTo({ top: 0, behavior: 'instant' }); });
    await shot(page, `c5-kitabxana-${String(width)}`);
  });
}

test('folders and several files at once', async ({ page }) => {
  await stub(page);
  const sent: unknown[] = [];
  await page.route('**/cms/{folders,library/move,bulk}', (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ json: { done: [{ kind: 'media', id: 'media-3' }], failed: [{ kind: 'media', id: 'media-5', title: 'Zod aşırımı.jpg', code: 'invalid', message: '' }], undo: true } });
  });
  await page.goto('/cms/media');
  await page.getByRole('button', { name: '+ Yeni qovluq' }).click();
  await page.getByRole('textbox', { name: 'Qovluğun adı' }).fill('Portretlər');
  await page.getByRole('button', { name: 'Yadda saxla' }).click();
  await expect.poll(() => sent.at(-1)).toEqual({ name: 'Portretlər' });
  await page.getByRole('checkbox', { name: 'Seç: saz-sesi.ogg' }).check();
  await page.getByRole('checkbox', { name: 'Seç: Zod aşırımı.jpg' }).check();
  const bar = page.getByRole('toolbar', { name: '2 seçilib' });
  await bar.getByLabel('Qovluğa köçür').selectOption('Tarixi fotolar');
  await expect.poll(() => sent.at(-1)).toEqual({ ids: ['media-3', 'media-5'], folderId: 'f1' });
  await page.getByRole('checkbox', { name: 'Seç: saz-sesi.ogg' }).check();
  await page.getByRole('checkbox', { name: 'Seç: Zod aşırımı.jpg' }).check();
  page.once('dialog', (d) => void d.accept());
  await bar.getByRole('button', { name: 'Zibil qutusuna at' }).click();
  await expect(page.getByRole('alert')).toContainText('Zod aşırımı.jpg');
  await page.getByRole('button', { name: 'Geri al' }).click();
  await expect.poll(() => sent.at(-1)).toEqual({ refs: [{ kind: 'media', id: 'media-3' }], action: 'restore' });
});
