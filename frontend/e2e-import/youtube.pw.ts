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
  // Click-to-load: a poster button, no iframe yet.
  await expect(page.locator('.yt-poster')).toBeVisible();
  await expect(page.locator('iframe')).toHaveCount(0);
});
