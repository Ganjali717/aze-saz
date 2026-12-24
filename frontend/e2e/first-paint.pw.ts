import { expect, test } from '@playwright/test';

// The line under the heading of the home page comes with the HTML, counts and
// all. The page must go on with the same words: nothing may blink.
test('the hero of the home page says the same from the first paint on', async ({ page, request }) => {
  const html = await (await request.get('/')).text();
  const lead = /<div id="first"[^>]*>.*?<p class="lead">([^<]+)<\/p>/.exec(html)?.[1];
  expect(lead).toMatch(/: \d+ aşıq, \d+ hava, \d+ şeir\. Hardan başlayaq\?$/);
  let answer = () => {};
  const held = new Promise<void>((ok) => { answer = ok; });
  await page.route('**/api/v1/home', async (r) => { await held; await r.continue(); });
  await page.goto('/');
  const shown = page.locator('#root .hero .lead');
  await expect(shown).toHaveText(lead ?? '');
  await expect(page.locator('#first')).toHaveCount(0);
  const home = page.waitForResponse('**/api/v1/home');
  answer();
  await home;
  await page.waitForLoadState('networkidle');
  await expect(shown).toHaveText(lead ?? '');
});
