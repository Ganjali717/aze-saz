import { expect, test, type Page } from '@playwright/test';
import { sections, stub } from './cmsStub';
import { routes } from './routes';

// No page writes an error to the console or throws (Definition of done).
function watch(page: Page) {
  const bad: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') bad.push(`${page.url()}: ${m.text()}`); });
  page.on('pageerror', (e) => bad.push(`${page.url()}: ${e.message}`));
  return bad;
}

test('the site', async ({ page }) => {
  test.setTimeout(180_000);
  const bad = watch(page);
  for (const r of routes.filter((x) => !x.path.startsWith('/cms'))) {
    await page.goto(r.path);
    await page.waitForLoadState('networkidle');
  }
  // The browser itself notes that the page of 404 answered 404.
  expect(bad.filter((x) => !(x.includes('/yoxdur-bele-sehife') && x.includes('404')))).toEqual([]);
});

test('the office', async ({ page }) => {
  test.setTimeout(180_000);
  await stub(page);
  const bad = watch(page);
  for (const s of sections) {
    await page.goto(`/cms/${s}`);
    await expect(page.locator('.cms-rail')).toBeVisible();
    await page.waitForLoadState('networkidle');
  }
  expect(bad).toEqual([]);
});
