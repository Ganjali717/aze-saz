import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { shot } from './cmsRows';

// The strings of a saz under the header and the menus under the strings
// (EM 24.12).
const menu = (page: Page) => page.locator('.nav-item.open .mega');
const band = (page: Page) => page.locator('.site-header .strings');

async function underTheStrings(page: Page) {
  // At rest: the menu slides in from above.
  await expect(menu(page)).toHaveCSS('opacity', '1');
  await expect(menu(page)).toHaveCSS('transform', 'none');
  const [m, b] = [await menu(page).boundingBox(), await band(page).boundingBox()];
  if (!m || !b) throw new Error('no box');
  expect(b.height).toBe(22);
  expect(m.y).toBeGreaterThanOrEqual(b.y + b.height);
  expect(m.x).toBeGreaterThanOrEqual(0);
  expect(m.x + m.width).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
}

test('a menu by keyboard: opens, moves, closes, gives the focus back', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ashiqlar');
  const nav = page.getByRole('navigation', { name: 'Əsas menyu' });
  const top = nav.getByRole('link', { name: 'Aşıqlar', exact: true });
  await expect(top).toHaveAttribute('aria-haspopup', 'true');
  await expect(top).toHaveAttribute('aria-expanded', 'false');
  await top.focus();
  await expect(menu(page)).toHaveCount(0); // the focus alone opens nothing
  await page.keyboard.press('ArrowDown');
  await expect(top).toHaveAttribute('aria-expanded', 'true');
  await expect(nav.getByRole('link', { name: 'Aşıqların siyahısı' })).toBeFocused();
  await underTheStrings(page);
  await expect(menu(page)).toContainText(/\d+ aşıq, kartlar və axtarış/);
  await page.keyboard.press('ArrowDown');
  await expect(nav.getByRole('link', { name: 'Ustadlar', exact: true })).toBeFocused();
  const { violations } = await new AxeBuilder({ page }).include('.site-header').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(top).toBeFocused();
  await expect(top).toHaveAttribute('aria-expanded', 'false');
  // Enter opens, Enter again follows; Space opens and closes.
  await page.keyboard.press('ArrowRight');
  const havas = nav.getByRole('link', { name: 'Havalar', exact: true });
  await expect(havas).toBeFocused();
  await page.keyboard.press('Space');
  await expect(havas).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Space');
  await expect(havas).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Enter');
  await expect(havas).toHaveAttribute('aria-expanded', 'true');
  await expect(page).toHaveURL(/\/ashiqlar$/);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/havalar$/);
  await expect(menu(page)).toHaveCount(0);
});

test('ArrowDown is in the menu at once, however slow the pictures are', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ashiqlar');
  await page.getByRole('navigation', { name: 'Əsas menyu' }).getByRole('link', { name: 'Aşıqlar', exact: true }).focus();
  const at = await page.evaluate(() => {
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    return document.activeElement?.textContent; // the same turn: no frame in between
  });
  expect(at).toContain('Aşıqların siyahısı');
});

test('every menu by mouse is under the strings and stays on the way to it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const path of ['/', '/ashiqlar']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    for (const item of await page.locator('.main-nav > ul > li').all()) {
      await item.locator('> a').hover();
      await underTheStrings(page);
    }
  }
  const item = page.locator('.main-nav > ul > li').first();
  await item.locator('> a').hover();
  const b = await band(page).boundingBox();
  const a = await item.boundingBox();
  if (!a || !b) throw new Error('no box');
  await page.mouse.move(a.x + 20, b.y + 11, { steps: 3 }); // over the strings, slowly
  await page.waitForTimeout(400);
  await expect(menu(page)).toHaveCount(1);
  await page.mouse.move(a.x + 20, b.y + 60, { steps: 3 });
  await page.getByRole('link', { name: 'Ustadlar', exact: true }).click();
  await expect(page).toHaveURL(/role=ustad/);
  await page.mouse.move(640, 700);
  await expect(menu(page)).toHaveCount(0);
});

test('touch: the first tap opens, the second follows', async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: 1366, height: 1024 }, hasTouch: true });
  const page = await c.newPage();
  await page.goto('/ashiqlar');
  const poems = page.getByRole('navigation', { name: 'Əsas menyu' }).getByRole('link', { name: 'Şeirlər', exact: true });
  await poems.tap();
  await expect(menu(page)).toHaveCount(1);
  await expect(page).toHaveURL(/\/ashiqlar$/);
  await poems.tap();
  await expect(page).toHaveURL(/\/seirler$/);
  await c.close();
});

test('the strings move under the mouse, but not when it is asked to be still', async ({ page }) => {
  const moving = () => page.evaluate(() => document.getAnimations().filter((a) => a instanceof CSSAnimation && a.animationName === 'pluck').length);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ashiqlar');
  await band(page).hover();
  await expect.poll(moving).toBeGreaterThan(0);
  await expect.poll(moving).toBe(0); // short
  await page.mouse.move(700, 600);
  await page.evaluate(() => { document.documentElement.classList.add('v-still'); });
  await band(page).hover();
  await page.waitForTimeout(150);
  expect(await moving()).toBe(0);
  await page.evaluate(() => { document.documentElement.classList.remove('v-still'); });
  await page.mouse.move(700, 600);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await band(page).hover();
  await page.waitForTimeout(150);
  expect(await moving()).toBe(0);
});

for (const width of [1440, 390]) {
  test(`pictures ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    for (const [name, path] of [['home', '/'], ['page', '/ashiqlar']] as const) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await expect(band(page)).toBeVisible();
      if (width === 1440) await page.locator('.main-nav > ul > li').nth(name === 'home' ? 4 : 0).locator('> a').hover();
      if (width === 1440) await underTheStrings(page);
      await shot(page, `s9-${name}-${String(width)}`);
    }
  });
}
