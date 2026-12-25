import { expect, test, type Page } from '@playwright/test';

const wav = (() => {
  const n = 8000 * 20; // 20 s of silence
  const b = Buffer.alloc(44 + n, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  return b;
})();
const card = (slug: string, more: object = {}) => ({
  id: slug, slug, title: `Yazı ${slug}`, type: 'ifa', kind: 'audio', durationSec: 20, files: { audio: { url: `/sound-${slug}.wav`, waveform: [] } }, ashiqs: [], havas: [], sources: [],
  recordedAt: null, transcript: null, license: null, licenseUrl: null, author: null, sourceUrl: null, sourceStatus: 'confirmed', rights: 'open', isSample: false, updatedAt: '2026-12-25T00:00:00Z', ...more,
});
async function recordings(page: Page) {
  await page.route('**/api/v1/media?*', (r) => r.fulfill({ json: { items: [card('a'), card('b'), card('c')], total: 3, facets: {}, nextCursor: null } }));
  await page.route('**/api/v1/media/a', (r) => r.fulfill({ json: card('a') }));
}
const radio = (page: Page) => page.locator('.site-header').getByRole('button', { name: /radiosu/ });

// QA #224: without a sound device every file says «play» and then fails.
test('the radio stops after one round of broken files', async ({ page }) => {
  await recordings(page);
  let asked = 0;
  await page.route('**/sound-*.wav', (r) => { asked++; return r.fulfill({ contentType: 'audio/wav', body: 'no sound' }); });
  await page.addInitScript(() => { document.addEventListener('loadstart', (e) => { e.target?.dispatchEvent(new Event('play')); }, true); });
  await page.goto('/ashiqlar');
  await radio(page).click();
  await expect(page.locator('.radio small')).toHaveText('Fayl oxunmadı');
  const after = asked;
  await page.waitForTimeout(1500);
  expect(asked).toBe(after);
  expect(asked).toBeLessThanOrEqual(6);
  await expect(radio(page)).toHaveAttribute('aria-pressed', 'false');
});

// QA #225: one sound at a time, whichever is started last.
test('the radio and the player of a page take turns', async ({ page }) => {
  await recordings(page);
  await page.route('**/sound-*.wav', (r) => r.fulfill({ contentType: 'audio/wav', body: wav }));
  await page.goto('/media/a');
  const sounding = () => page.evaluate(() => [...document.querySelectorAll('audio')].filter((a) => !a.paused).length);
  await radio(page).click();
  await expect(radio(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(sounding).toBe(1);
  const player = page.locator('.phead-player').getByRole('button').first();
  await player.click();
  await expect(radio(page)).toHaveAttribute('aria-pressed', 'false');
  expect(await sounding()).toBe(1);
  await radio(page).click();
  await expect(radio(page)).toHaveAttribute('aria-pressed', 'true');
  expect(await sounding()).toBe(1);
});
