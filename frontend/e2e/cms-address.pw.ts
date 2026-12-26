// Addresses that lead nowhere (staging 24.12): /cms/items/media/<id> grew into
// …/panel/panel/panel/… for ever.
import { expect, test } from '@playwright/test';
import { stub } from './cmsStub';

for (const [from, to] of [
  ['/cms/items/media/media-1', '/cms/material/media/media-1'],
  ['/cms/items/media/media-1?a=1#fayl', '/cms/material/media/media-1?a=1#fayl'],
  ['/cms/items/hava', '/cms/material?kind=hava'],
  ['/cms/items', '/cms/material'],
  ['/cms/yoxdur/bele/sehife', '/cms/panel'],
  ['/cms/material/media/media-1/panel/panel', '/cms/panel'],
]) {
  test(`${from} leads to ${to}, once`, async ({ page }) => {
    await stub(page);
    const seen: string[] = [];
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) seen.push(new URL(f.url()).pathname); });
    await page.goto(from);
    await expect(page).toHaveURL((u) => u.pathname + u.search + u.hash === to);
    await expect(page.locator('#cms-main h1, #cms-main input').first()).toBeVisible();
    await page.waitForTimeout(500);
    // Still there once everything has come: an editor that broke half a second
    // later used to pass here, or fail, by chance.
    await expect(page.locator('#cms-main h1, #cms-main input').first()).toBeVisible();
    await expect(page.getByText('Bizdə xəta baş verdi')).toHaveCount(0);
    const path = (s: string) => s.replace(/[?#].*/, '');
    expect(new URL(page.url()).pathname).toBe(path(to));
    // One step from the one to the other, nothing in between.
    expect(seen.filter((p, i) => p !== seen[i - 1])).toEqual([path(from), path(to)]);
    // Back is where the person came from, not the old address again.
    await page.goBack();
    expect(page.url()).toBe('about:blank');
  });
}
