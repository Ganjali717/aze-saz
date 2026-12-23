import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// research/media/youtube-goyce.json → api import → the site (EM 23.12): the
// cards are in the media archive and on the page of the linked hava.
interface Entry {
  source: string;
  youtubeId: string;
  title: string;
  havaSlug?: string | null;
}
const manifest = JSON.parse(readFileSync(new URL('../../research/media/youtube-goyce.json', import.meta.url), 'utf8')) as { items: Entry[] };
const videos = manifest.items.filter((e) => e.source === 'youtube');
const goycegulu = videos.filter((e) => e.havaSlug === 'goycegulu');

test('every YouTube entry of the manifest has a card on /media', async ({ page }) => {
  expect(videos.length).toBeGreaterThan(0);
  await page.goto('/media');
  for (const v of videos) await expect(page.getByRole('heading', { name: v.title, exact: true })).toBeVisible();
});

test('hava/goycegulu lists its recording and the card opens the player', async ({ page }) => {
  expect(goycegulu.length).toBeGreaterThan(0);
  await page.goto('/hava/goycegulu');
  await page.getByRole('tab', { name: /^İfa variantları/ }).click();
  for (const v of goycegulu) await expect(page.getByRole('heading', { name: v.title, exact: true })).toBeVisible();
  await page.getByRole('heading', { name: goycegulu[0].title, exact: true }).getByRole('link').click();
  await expect(page).toHaveURL(/\/media\/.+-yt-[0-9a-f]{8}$/);
});

// Privacy and CSP (EM 23.12, P1): nothing goes to YouTube before the click;
// the click opens the youtube-nocookie player and the site's CSP allows it.
test('no request to YouTube before the click, the player after it', async ({ page }) => {
  const foreign: string[] = [];
  const violations: string[] = [];
  // Both the requests sent and those the CSP stopped count.
  const isYouTube = (u: string) => /(^|\.)(youtube|youtube-nocookie|ytimg|googlevideo)\.com$/.test(new URL(u).hostname);
  page.on('request', (r) => {
    if (r.url().startsWith('http') && isYouTube(r.url())) foreign.push(r.url());
  });
  await page.exposeFunction('reportCSP', (v: string) => violations.push(v));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      (window as unknown as { reportCSP: (v: string) => void }).reportCSP(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  // The test needs the frame, not YouTube itself.
  await page.route('https://www.youtube-nocookie.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<p>player</p>' }));

  await page.goto('/media');
  await page.waitForLoadState('networkidle');
  await page.goto('/hava/goycegulu');
  await page.getByRole('tab', { name: /^İfa variantları/ }).click();
  await page.getByRole('heading', { name: goycegulu[0].title, exact: true }).getByRole('link').click();
  await expect(page).toHaveURL(/\/media\//);
  // The header the server sends with this very page (EM 23.12), not the one
  // of the page the SPA was opened on.
  const csp = (await page.reload())?.headers()['content-security-policy'] ?? '';
  const directive = (name: string) => csp.split('; ').find((d) => d.startsWith(`${name} `)) ?? '';
  expect(page.url()).toMatch(/\/media\/.+-yt-[0-9a-f]{8}$/);
  expect(directive('frame-src').split(' ')).toContain('https://www.youtube-nocookie.com');
  expect(directive('img-src')).not.toBe('');
  expect(csp).not.toContain('ytimg');
  const poster = page.locator('.yt-poster');
  await expect(poster).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.locator('iframe')).toHaveCount(0);
  expect(foreign).toEqual([]);
  expect(violations).toEqual([]);

  // The box keeps its size (the click itself may scroll the page).
  const size = async () => {
    const b = await page.locator('.yt-box').boundingBox();
    return [b?.width, b?.height];
  };
  const before = await size();
  await poster.click();
  const frame = page.locator('.yt-box iframe');
  await expect(frame).toHaveAttribute('src', new RegExp(`^https://www\\.youtube-nocookie\\.com/embed/${goycegulu[0].youtubeId}\\?`));
  await expect(page.frameLocator('.yt-box iframe').getByText('player')).toBeVisible();
  expect(await size()).toEqual(before);
  expect(violations).toEqual([]);
});
