import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// C1, part 3: the command palette (Ctrl K), messages with «Geri al» and
// server errors in the editor's language. The CMS API is stubbed.
const session = { user: { id: 'u1', email: 'redaktor@example.az', role: 'super_admin', csrfToken: 'x' } };
const item = (kind: string, id: string, title: string, workflow = 'draft') => ({
  kind, id, slug: id, title, workflow, sourceStatus: 'checking', rights: 'open', isSample: true, updatedAt: '2026-12-21T10:00:00Z',
});
const found = [item('ashiq', 'numune-1', 'Aşıq Nümunə', 'published'), item('poem', 'numune-2', 'Nümunə qoşma'), item('hava', 'numune-3', 'Nümunə havası', 'in_review')];

async function stub(page: Page, opts: { slow?: boolean; fail?: boolean } = {}) {
  const posts: string[] = [];
  let stage = 'draft';
  await page.route('**/api/v1/cms/**', async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname.replace('/api/v1', '');
    if (p === '/cms/session') return route.fulfill({ json: session });
    if (p === '/cms/dashboard') return route.fulfill({ json: { dashboard: { workflow: {}, byKind: {}, newInbox: 0, trash: 0, redirects: 0, recentAudit: [] }, sitemap: { urls: 0, builtAt: '2026-12-22T08:00:00Z' } } });
    if (p === '/cms/search') {
      if (opts.slow) await new Promise((r) => setTimeout(r, 400));
      return route.fulfill({ json: { items: /^(n|N)/.test(url.searchParams.get('q') ?? '') ? found : [] } });
    }
    if (p.endsWith('/workflow')) {
      if (opts.fail) return route.fulfill({ status: 422, json: { error: { code: 'invalid', message: 'name at least one source before publishing' } } });
      stage = (route.request().postDataJSON() as { to: string }).to;
      posts.push(stage);
      return route.fulfill({ json: { nextStates: stage === 'in_edit' ? ['draft', 'in_review'] : ['in_edit'] } });
    }
    if (p === '/cms/items') return route.fulfill({ json: { items: [item('ashiq', 'numune-1', 'Aşıq Nümunə', stage)], nextCursor: null } });
    return route.fulfill({ json: {} });
  });
  return posts;
}

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([]);
}

async function shot(page: Page, name: string) {
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png` });
}

for (const width of [1440, 768, 390]) {
  test(`palette and message at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 800 });
    await stub(page);
    await page.goto('/cms/material');
    await page.getByRole('button', { name: 'İrəli →' }).click();
    const toast = page.locator('.cms-toast');
    await expect(toast.getByRole('paragraph')).toHaveText('«Aşıq Nümunə» Redaktədə mərhələsinə keçdi');
    await axe(page);
    await shot(page, `c1-toast-${String(width)}`);
    await page.keyboard.press('Control+k');
    await page.getByRole('dialog').getByRole('combobox').fill('nümunə');
    await expect(page.getByRole('dialog').getByRole('option')).toHaveCount(3);
    await expect(page.getByRole('dialog').getByRole('option').first()).toContainText('Aşıq Nümunə');
    await axe(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await shot(page, `c1-palitra-${String(width)}`);
  });
}

test('actions and sections by keyboard, without Azerbaijani letters', async ({ page }) => {
  await stub(page);
  await page.goto('/cms/material');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Control+k');
  const box = page.getByRole('dialog').getByRole('combobox');
  await box.fill('yeni seir');
  await expect(page.getByRole('dialog').getByRole('option')).toHaveText(['Yeni şeir']);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/cms\/yeni\/poem$/);
  await page.keyboard.press('Control+k');
  await box.fill('zibil');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/cms\/zibil$/);
  await page.keyboard.press('Control+k');
  await box.fill('qqq');
  await expect(page.locator('.cms-hits-note')).toContainText('Heç nə tapılmadı');
  await expect(box).toHaveAttribute('aria-controls', 'cms-search-hits');
});

test('Enter before the answer opens the first material found', async ({ page }) => {
  await stub(page, { slow: true });
  await page.goto('/cms/panel');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.getByRole('dialog').getByRole('combobox').fill('numune');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/cms\/material\/ashiq\/numune-1$/);
});

test('«Geri al» moves the material back; the message leaves by itself', async ({ page }) => {
  await page.clock.install();
  const posts = await stub(page);
  await page.goto('/cms/material');
  await page.getByRole('button', { name: 'İrəli →' }).click();
  await page.getByRole('button', { name: 'Geri al' }).click();
  const toast = page.locator('.cms-toast');
  await expect(toast).toHaveCount(1);
  await expect(toast.getByRole('paragraph')).toHaveText('«Aşıq Nümunə» Qaralama mərhələsinə keçdi');
  expect(posts).toEqual(['in_edit', 'draft']);
  // It waits while the pointer is on it.
  await toast.hover();
  await page.clock.runFor(30_000);
  await expect(toast).toHaveCount(1);
  await page.mouse.move(0, 0);
  await page.clock.runFor(7_000);
  await expect(toast).toHaveCount(0);
});

test('a refused move says why, in Azerbaijani', async ({ page }) => {
  await stub(page, { fail: true });
  await page.goto('/cms/material');
  await page.getByRole('button', { name: 'İrəli →' }).click();
  await expect(page.getByRole('alert')).toHaveText('Dərc etməzdən əvvəl ən azı bir mənbə göstərin.');
  await expect(page.locator('.cms-toast')).toHaveCount(0);
});
