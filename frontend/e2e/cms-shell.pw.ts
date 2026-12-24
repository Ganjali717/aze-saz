import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { board, editors } from './cmsRows';

// The CMS frame of mockup V2Lovhe (docs/design/cms-mockups): no public
// header/topbar/footer, a panel of 232 or 64 px, a bottom bar on a phone, no text under
// 12px, content ≤ 1440px. The CMS
// API is stubbed: the e2e server has no database. SHOTS_DIR saves the
// screenshots for MORNING.md.
const session = { user: { id: 'u1', email: 'redaktor@example.az', role: 'super_admin', csrfToken: 'x' } };
const dashboard = {
  dashboard: {
    workflow: { draft: 12, in_edit: 3, in_review: 4, approved: 1, published: 38 },
    byKind: {
      ashiq: { draft: 5, in_review: 2, published: 18 },
      hava: { draft: 4, in_edit: 3, published: 11 },
      poem: { draft: 3, in_review: 2, approved: 1, published: 9 },
    },
    newInbox: 2,
    trash: 1,
    redirects: 6,
    recentAudit: [{ id: 1, at: '2026-12-22T08:10:00Z', actor: 'redaktor@example.az', action: 'workflow:published', entity: 'item', entityId: 'ashiq/numune-asiq-1' }],
  },
  sitemap: { urls: 214, builtAt: '2026-12-22T08:00:00Z' },
};
const items = {
  items: Array.from({ length: 8 }, (_, i) => ({
    kind: i % 2 ? 'hava' : 'ashiq',
    id: `numune-${i + 1}`,
    slug: `numune-${i + 1}`,
    title: i % 2 ? `Nümunə hava ${i + 1}` : `Nümunə aşıq ${i + 1}`,
    workflow: ['draft', 'in_edit', 'in_review', 'published'][i % 4],
    sourceStatus: 'checking',
    rights: 'open',
    isSample: true,
    updatedAt: '2026-12-21T10:00:00Z',
    assignee: null,
    tags: [],
    filled: 50,
    missingRequired: [],
    missingRecommended: [],
    detail: {},
  })),
  nextCursor: null,
  counts: { ashiq: 4, hava: 4 },
};

async function stub(page: Page) {
  await page.route('**/api/v1/cms/**', async (route) => {
    const p = new URL(route.request().url()).pathname;
    const json = p.endsWith('/cms/session') ? session : p.endsWith('/cms/dashboard') ? dashboard : p.endsWith('/cms/board') ? board() : p.endsWith('/cms/items') ? items : p.endsWith('/cms/editors') ? editors : {};
    await route.fulfill({ json });
  });
}

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([]);
}

async function shot(page: Page, name: string) {
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png` });
}

for (const width of [1920, 1440, 1024, 768, 390]) {
  test(`CMS frame at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 800 });
    await page.clock.setFixedTime(new Date('2026-12-23T09:10:00'));
    await stub(page);
    for (const path of ['/cms/panel', '/cms/material']) {
      await page.goto(path);
      await expect(page.locator('h1.cms-title')).toBeVisible();
      await expect(page.locator('.topbar, .site-header, footer, .mega')).toHaveCount(0);
      const rail = await page.locator('.cms-rail').boundingBox();
      if (width >= 768) expect(rail).toMatchObject({ x: 0, y: 0, width: width >= 1280 ? 232 : 64, height: 800 });
      else expect((rail?.y ?? 0) + (rail?.height ?? 0)).toBe(844);
      const content = await page.locator('.cms-content').boundingBox();
      expect(content?.width).toBeLessThanOrEqual(1440);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      // No visible text under 12px.
      const small = await page.evaluate(() => {
        const out: string[] = [];
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) {
          const n = walk.currentNode;
          const el = n.parentElement;
          if (!el || !n.textContent?.trim()) continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === 'hidden') continue;
          if (el.closest('.sr-only')) continue;
          const fs = parseFloat(getComputedStyle(el).fontSize);
          if (fs < 12) out.push(`${String(fs)}px ${el.tagName.toLowerCase()}.${el.className}: ${n.textContent.trim().slice(0, 30)}`);
        }
        return out;
      });
      expect(small).toEqual([]);
      expect(await page.locator('*').count()).toBeLessThan(1500);
      await axe(page);
      await shot(page, `cms${path.replace(/\//g, '-')}-${String(width)}`);
    }
  });
}

test('greeting, commands and the inbox badge', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-23T09:10:00'));
  await stub(page);
  await page.goto('/cms/panel');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sabahınız xeyir');
  await expect(page.locator('.cms-hello p')).toHaveText('Çərşənbə, 23 dekabr');
  await expect(page.getByRole('link', { name: /Müraciət/ })).toContainText('2');
  await expect(page.getByRole('link', { name: /4 material sizi gözləyir/ })).toHaveAttribute('href', '/cms/material?workflow=in_review');
  await page.getByRole('button', { name: /Nə etmək istəyirsiniz/ }).click();
  await expect(page.getByPlaceholder('Material, bölmə və ya əməliyyat…')).toBeFocused();
  // Reopened at once, before the dialog has reported its closing.
  await page.evaluate(() => {
    document.querySelector('dialog')?.close();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
  });
  await expect(page.getByPlaceholder('Material, bölmə və ya əməliyyat…')).toBeFocused();
});

test('the rail marks the section and its tabs, by keyboard too', async ({ page }) => {
  await stub(page);
  await page.goto('/cms/panel');
  const rail = page.getByRole('navigation', { name: 'CMS bölmələri' });
  await expect(rail.locator('[aria-current=page]')).toHaveText('Lövhə');
  await rail.getByRole('link', { name: 'Materiallar' }).focus();
  await page.keyboard.press('Enter');
  await expect(rail.locator('[aria-current=page]')).toHaveText('Materiallar');
  await page.getByRole('link', { name: 'Zibil qutusu' }).click();
  await expect(page).toHaveURL(/\/cms\/zibil$/);
  await expect(rail.locator('[aria-current=page]')).toHaveText('Materiallar');
  // The user menu opens beside the rail, closes on Escape, focus stays.
  const me = page.locator('.cms-me summary');
  await me.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Çıxış' })).toBeVisible();
  await axe(page);
  await shot(page, 'cms-profile-menu-1280');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Çıxış' })).toBeHidden();
  await expect(me).toBeFocused();
});

const rail = (page: Page) => page.getByRole('navigation', { name: 'CMS bölmələri' });
const width = async (page: Page) => (await rail(page).boundingBox())?.width;

for (const at of [1440, 1024]) {
  test(`the panel folds and opens at ${String(at)}, by the button and by Ctrl+\\, and is remembered`, async ({ page }) => {
    await page.setViewportSize({ width: at, height: 800 });
    await page.clock.setFixedTime(new Date('2026-12-23T09:10:00'));
    await stub(page);
    await page.goto('/cms/material');
    const first = at >= 1280;
    const button = rail(page).getByRole('button', { name: 'Menyunu aç / bağla' });
    const size = (open: boolean) => (open ? 232 : 64);
    const is = async (open: boolean) => {
      await expect.poll(() => width(page)).toBe(size(open));
      await expect(button).toHaveAttribute('aria-expanded', String(open));
      // The names, the parts and the count are there in both.
      await expect(rail(page).locator('.cms-rail-list .cms-rail-word').first()).toBeVisible({ visible: open });
      await expect(rail(page).getByRole('link', { name: 'Müraciət 2 yeni müraciət' })).toContainText('2');
      await expect(rail(page).locator('[aria-current=page]')).toHaveAccessibleName('Materiallar');
      // The page takes the rest of the width, without scrolling sideways.
      const main = await page.locator('.cms-main').boundingBox();
      expect([main?.x, main?.width]).toEqual([size(open), at - size(open)]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    };
    await expect(button).toHaveAttribute('aria-controls', 'cms-rail');
    await is(first);
    await shot(page, `c11-panel-${first ? 'aciq' : 'bagli'}-${String(at)}`);
    await button.click();
    await is(!first);
    await axe(page);
    await page.mouse.move(600, 400);
    await shot(page, `c11-panel-${first ? 'bagli' : 'aciq'}-${String(at)}`);
    await page.reload();
    await is(!first);
    await page.keyboard.press('Control+\\');
    await is(first);
  });
}

test('icons say their name to the mouse and to the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await stub(page);
  await page.goto('/cms/panel');
  const tip = page.locator('.cms-tip');
  await rail(page).getByRole('link', { name: 'Komanda' }).hover();
  await expect(tip).toHaveText('Komanda');
  const box = await tip.boundingBox();
  expect(box?.x).toBeGreaterThanOrEqual(64);
  await shot(page, 'c11-ipucu-1024');
  await page.mouse.move(700, 400);
  await expect(tip).toHaveCount(0);
  await rail(page).getByRole('link', { name: 'Materiallar' }).focus();
  await expect(tip).toHaveText('Materiallar');
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
  // With the words in sight there is nothing to add.
  await page.keyboard.press('Control+\\');
  await rail(page).getByRole('link', { name: 'Komanda' }).hover();
  await expect(tip).toHaveCount(0);
});

test('a low screen reaches every section, search and the user', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 460 });
  await stub(page);
  await page.goto('/cms/panel');
  await rail(page).getByRole('link', { name: 'Ayarlar' }).scrollIntoViewIfNeeded();
  await expect(rail(page).getByRole('link', { name: 'Ayarlar' })).toBeInViewport();
  await expect(page.locator('.cms-me summary')).toBeInViewport();
  await expect(rail(page).getByRole('button', { name: /^Axtar/ })).toBeInViewport();
});

test('no movement where it is not wanted', async ({ page }) => {
  await stub(page);
  const time = () => page.locator('.cms-root').evaluate((e) => getComputedStyle(e).transitionDuration);
  await page.goto('/cms/panel');
  await expect(rail(page)).toBeVisible();
  expect(await time()).toBe('0.2s');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(parseFloat(await time())).toBeLessThan(0.001);
});

test('phone: all of the panel is a drawer behind «Menyu»', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stub(page);
  await page.goto('/cms/panel');
  const button = page.getByRole('button', { name: 'Menyu', exact: true });
  const drawer = page.getByRole('dialog', { name: 'Menyu' });
  await button.click();
  await expect(drawer.getByRole('button', { name: 'Çıxış' })).toBeVisible();
  await expect(drawer.getByRole('link', { name: 'Lövhə' })).toHaveAttribute('aria-current', 'page');
  await axe(page);
  await expect.poll(async () => (await drawer.boundingBox())?.x).toBe(0);
  await shot(page, 'cms-phone-menu-390');
  // The focus stays inside.
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => { const a = document.activeElement; return a === document.body || Boolean(a?.closest('dialog')); })).toBe(true);
  }
  // Escape, a touch beside it and a swipe close it; the focus goes back.
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(button).toBeFocused();
  await button.click();
  await page.mouse.click(370, 300);
  await expect(drawer).toHaveCount(0);
  await button.click();
  await drawer.evaluate((d) => {
    const at = (x: number) => new Touch({ identifier: 1, target: d, clientX: x, clientY: 300 });
    d.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [at(250)], changedTouches: [at(250)] }));
    d.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [at(120)] }));
  });
  await expect(drawer).toHaveCount(0);
  await button.click();
  await drawer.getByRole('link', { name: 'Komanda' }).click();
  await expect(page).toHaveURL(/istifadeci$/);
  await expect(drawer).toHaveCount(0);
});
