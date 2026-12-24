import { mkdtempSync, openSync, ftruncateSync, closeSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { signIn } from './signIn';

// Large files in parts (C5) on the real API and a real S3 store: straight
// from the browser, so the page's CSP and the bucket's CORS are tested too.
test.skip(!process.env.E2E_S3 || process.env.E2E_RUN !== 'bos', 'needs an object store (S3_ENDPOINT)');
test.describe.configure({ mode: 'serial', timeout: 60_000 });

const MB = 2 ** 20;
const dir = mkdtempSync(join(tmpdir(), 'goyce-e2e-'));
// ASCII names: Chromium opens a path in the locale of its process.
function bigFile(name: string, head: string): string {
  const path = join(dir, name);
  const f = openSync(path, 'w');
  writeSync(f, head);
  ftruncateSync(f, 120 * MB); // three parts, sparse
  closeSync(f);
  return path;
}

let page: Page;
test.beforeAll(async ({ browser }) => {
  page = await (await browser.newContext()).newPage();
  await signIn(page, 'demo-media@goyce.local');
});
test.afterAll(() => page.context().close());

const isPart = (url: URL) => url.searchParams.has('partNumber');
const zone = () => page.locator('.cms-drop');

test('a lost part is sent again, a reload goes on where it stopped', async () => {
  const path = bigFile('uzun-saz.mp3', 'ID3');
  await page.goto('/cms/yeni');
  const seen: string[] = [];
  let lost = 0;
  await page.route(isPart, async (route) => {
    const n = new URL(route.request().url()).searchParams.get('partNumber') ?? '';
    if (route.request().method() === 'PUT') seen.push(n);
    if (n === '1' && lost++ === 0) return route.abort('connectionreset');
    if (n === '3') return; // hangs
    return route.continue();
  });
  await zone().locator('input[type=file]').setInputFiles(path);
  await expect(zone().getByRole('listitem')).toContainText('83%', { timeout: 30_000 });
  expect(seen.filter((n) => n === '1')).toHaveLength(2);

  await page.unroute(isPart);
  await page.reload();
  const unfinished = page.getByRole('region', { name: 'Yarımçıq yükləmələr' });
  await expect(unfinished).toContainText('uzun-saz.mp3');
  await expect(unfinished).toContainText('83% yüklənib');
  const again: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'PUT') again.push(new URL(r.url()).searchParams.get('partNumber') ?? '');
  });
  await zone().locator('input[type=file]').setInputFiles(path);
  await expect(zone()).toContainText('1 qaralama yaradıldı.', { timeout: 30_000 });
  expect(again).toEqual(['3']);
  await expect(unfinished).toHaveCount(0);
  await zone().getByRole('link', { name: 'uzun-saz.mp3' }).click();
  // No scanner here: the file waits, nothing of it is stored (fail closed).
  await expect(page.getByText('virus yoxlaması gözlənilir')).toBeVisible({ timeout: 20_000 });
});

test('a small file goes to the server in one piece', async () => {
  await page.goto('/cms/yeni');
  const parts: string[] = [];
  const watch = (r: { url: () => string }) => { if (isPart(new URL(r.url()))) parts.push(r.url()); };
  page.on('request', watch);
  // A real picture, one pixel: the server looks at what is inside.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await zone().locator('input[type=file]').setInputFiles([
    { name: 'kicik.png', mimeType: 'image/png', buffer: png },
    { name: 'yalan.png', mimeType: 'image/png', buffer: Buffer.from('MZ not a picture') },
  ]);
  await expect(zone()).toContainText('1 qaralama yaradıldı.', { timeout: 30_000 });
  await expect(zone().getByRole('listitem').filter({ hasText: 'yalan.png' })).toContainText('Bu fayl növü qəbul olunmur');
  page.off('request', watch);
  expect(parts).toEqual([]);
  await zone().getByRole('link', { name: 'kicik.png' }).click();
  await expect(page).toHaveURL(/\/cms\/material\/media\//);
});

test('cancelled by hand: nothing is left', async () => {
  await page.goto('/cms/yeni');
  await page.route(isPart, (route) => (route.request().url().includes('partNumber=3') ? undefined : route.continue()));
  await zone().locator('input[type=file]').setInputFiles(bigFile('legv.mp3', 'ID3'));
  await expect(zone().getByRole('listitem')).toContainText('83%', { timeout: 30_000 });
  const gone = page.waitForResponse((r) => r.request().method() === 'DELETE');
  await zone().getByRole('button', { name: /legv\.mp3/ }).click();
  expect((await gone).status()).toBe(204);
  await page.unroute(isPart);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('.cms-unfinished')).toHaveCount(0);
});

test('not a media file: refused in words', async () => {
  await page.goto('/cms/yeni');
  await zone().locator('input[type=file]').setInputFiles(bigFile('proqram.mp4', 'MZ'));
  await expect(zone().getByRole('listitem')).toContainText('Bu fayl növü qəbul olunmur', { timeout: 30_000 });
});
