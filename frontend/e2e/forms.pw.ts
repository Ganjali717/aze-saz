import { expect, test } from '@playwright/test';
import { axe, shot } from './cmsRows';
import { stub } from './cmsStub';

// «Material təqdim et» with files, and what an editor sees of it.
test('a visitor sends files with the text', async ({ page }) => {
  // The build of the tests has no Turnstile key, so the button stays off: the
  // form is sent as Enter would. The check itself is tested on the server.
  const send = () => page.getByRole('form', { name: 'Yoxlayın və göndərin' }).evaluate((f: HTMLFormElement) => { f.requestSubmit(); });
  let body = '';
  let status = 413;
  await page.route('**/api/v1/submissions', async (route) => {
    body = route.request().postDataBuffer()?.toString('latin1') ?? '';
    await route.fulfill({ status, json: status === 202 ? { status: 'received' } : { error: { code: 'too_large', message: 'request body is too large' } } });
  });
  await page.goto('/haqqinda/teqdim');
  await page.locator('input[name=ad]').fill('Elçin');
  await page.locator('input[name=email]').fill('e@example.az');
  await page.locator('textarea[name=desc]').fill('Babamın arxivindən');
  await page.locator('input[name=rights]').check();
  const files = page.locator('.form-files input[type=file]');
  await files.setInputFiles([{ name: 'virus.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('MZ') }]);
  await expect(page.locator('.form-files')).toContainText('virus.exe');
  await files.setInputFiles([1, 2, 3, 4, 5, 6].map((n) => ({ name: `${String(n)}.png`, mimeType: 'image/png', buffer: Buffer.from('png') })));
  await expect(page.getByText('Ən çox 5 audio')).toBeVisible();
  await files.setInputFiles([{ name: 'ali.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('ID3-sound') }, { name: 'toy.png', mimeType: 'image/png', buffer: Buffer.from('png') }]);
  await axe(page);
  await page.getByRole('button', { name: /Davam et/ }).click();
  await expect(page.getByRole('heading', { name: '2. Yoxlayın və göndərin' })).toBeFocused();
  await axe(page);
  await send();
  await expect(page.getByText('Fayllar çox böyükdür')).toBeVisible();
  await expect(page.locator('.pform-file').first()).toContainText('ali.mp3'); // not lost
  status = 202;
  await send();
  await expect(page.getByRole('heading', { name: '3. Təşəkkür edirik!' })).toBeFocused();
  expect(body.indexOf('name="data"')).toBeLessThan(body.indexOf('name="file"'));
  expect(body).toContain('ID3-sound');
});

for (const width of [1440, 390]) {
  test(`inbox ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await stub(page);
    await page.goto('/cms/moderasiya');
    const entry = page.getByRole('region', { name: 'Mövzu' });
    await expect(entry).toContainText('Antivirus: təmiz');
    await expect(entry).toContainText('Yoxlanılır');
    await axe(page);
    await shot(page, `c8-muraciet-${String(width)}`);
    const sent = page.waitForRequest((r) => r.url().endsWith('/submissions/s1/draft'));
    await entry.getByRole('button', { name: 'Qaralama yarat' }).click();
    await page.getByRole('menuitem', { name: 'Arxiv' }).click();
    expect((await sent).postDataJSON()).toEqual({ kind: 'archive' });
    await entry.getByRole('button', { name: 'Rədd et' }).click();
    await expect(page.getByText('Fayllar zibil qutusuna düşəcək.')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}
