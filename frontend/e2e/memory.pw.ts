import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

// M4.1: 50 rounds of in-app navigation with the audio and HLS players
// opened must not grow the JS heap by more than 20 MB. The e2e server has
// no object storage, so media items get small fixture files here.
const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'media');
const AUDIO = '/tarixi-sesyazma-arxiv-numunesi-1';
const VIDEO = '/radio-ve-tv-arxiv-numunesi-2';
const ROUTES = ['/', '/ashiqlar', '/ashiq/numune-asiq-1', `/media${AUDIO}`, '/havalar', `/media${VIDEO}`, '/hava/goyce-gulu', '/kitabxana'];

const served: Record<string, number> = {};

async function mockMedia(page: Page) {
  await page.route('**/e2e-media/**', async (route) => {
    const name = new URL(route.request().url()).pathname.replace('/e2e-media/', '');
    served[name] = (served[name] ?? 0) + 1;
    const type = name.endsWith('.m4a') ? 'audio/mp4' : name.endsWith('.mpeg') ? 'video/mp2t' : 'application/vnd.apple.mpegurl';
    await route.fulfill({ body: readFileSync(join(fixtures, name)), contentType: type });
  });
  await page.route(/\/api\/v1\/media\/[^/?]+$/, async (route) => {
    const res = await route.fetch();
    const item = (await res.json()) as { kind: string; files?: unknown };
    item.files =
      item.kind === 'video'
        ? { video: { hls: '/e2e-media/hls/master.m3u8', width: 160, height: 90, durationSec: 2 } }
        : { audio: { url: '/e2e-media/audio.m4a', mime: 'audio/mp4', durationSec: 3, peaks: Array.from({ length: 50 }, (_, i) => (i % 7) / 7) } };
    await route.fulfill({ response: res, json: item });
  });
}

async function go(page: Page, path: string) {
  await page.evaluate((p) => {
    window.history.pushState({}, '', p);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
  await page.waitForLoadState('networkidle');
  if (path.endsWith(AUDIO)) {
    // Wait for the player: isVisible() right after navigation raced the
    // render and skipped the click (flaky audio.m4a check, 22.12).
    const play = page.getByRole('button', { name: /Dinlə|Oxut|Play/i }).first();
    await play.waitFor({ state: 'visible' });
    await play.click();
  }
  if (path.endsWith(VIDEO)) {
    const v = page.locator('video').first();
    await v.waitFor();
    await v.evaluate((el: HTMLVideoElement) => el.play().catch(() => undefined));
    await page.waitForTimeout(300);
  }
}

test('50 navigations with players grow the JS heap by ≤ 20 MB', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'heap metrics need CDP');
  test.setTimeout(240_000);
  await mockMedia(page);
  await page.goto('/');
  const cdp = await page.context().newCDPSession(page);
  const heap = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    await cdp.send('HeapProfiler.collectGarbage');
    const { usedSize } = await cdp.send('Runtime.getHeapUsage');
    return usedSize / 1048576;
  };
  for (const r of ROUTES) await go(page, r); // warm: chunks, fonts, query cache
  const before = await heap();
  for (let i = 0; i < 50; i++) await go(page, ROUTES[i % ROUTES.length] ?? '/');
  await go(page, '/');
  const after = await heap();
  console.log(`JS heap: ${before.toFixed(1)} MB → ${after.toFixed(1)} MB (+${(after - before).toFixed(1)})`);
  expect(after - before).toBeLessThanOrEqual(20);
  // The players really ran: audio fetched, HLS playlist and segments loaded.
  expect(served['audio.m4a'] ?? 0).toBeGreaterThan(0);
  expect(served['hls/master.m3u8'] ?? 0).toBeGreaterThan(0);
  expect(served['hls/seg0.mpeg'] ?? 0).toBeGreaterThan(0);
});
