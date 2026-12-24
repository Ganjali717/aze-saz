import { expect, test, type Page } from '@playwright/test';
import { axe, board, dashboard, editors, row, session, shot } from './cmsRows';

// Choosing rows, bulk actions with «Geri al», the report of what stayed,
// saved views (C2, part 2).
const rows = [
  row('ashiq', 'numune-1', 'Nümunə aşıq', { workflow: 'approved', tags: ['yoxla'] }),
  row('poem', 'numune-2', 'Nümunə şeir', { workflow: 'in_review' }),
  row('hava', 'numune-3', 'Nümunə hava'),
  ...Array.from({ length: 9 }, (_, i) => row('publication', `nesr-${String(i + 1)}`, `Nümunə nəşr ${String(i + 1)}`)),
];
type Body = Record<string, unknown> & { refs: { kind: string; id: string }[]; action: string };

async function stub(page: Page, role = 'super_admin') {
  const sent: Body[] = [];
  const views: { id: string; name: string; query: string }[] = [];
  await page.route('**/api/v1/cms/**', async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname.replace('/api/v1', '');
    const method = route.request().method();
    if (p === '/cms/session') return route.fulfill({ json: { user: { ...session.user, role } } });
    if (p === '/cms/dashboard') return route.fulfill({ json: dashboard });
    if (p === '/cms/board') return route.fulfill({ json: board() });
    if (p === '/cms/editors') return route.fulfill({ json: editors });
    if (p === '/cms/items') return route.fulfill({ json: { items: rows, total: rows.length, page: 1, pageSize: 50, counts: { ashiq: 1, poem: 1, hava: 1, publication: 9 } } });
    if (p === '/cms/views' && method === 'POST') {
      const v = { id: `v${String(views.length + 1)}`, ...(route.request().postDataJSON() as { name: string; query: string }) };
      views.push(v);
      return route.fulfill({ status: 201, json: v });
    }
    if (p === '/cms/views') return route.fulfill({ json: { items: views } });
    if (p.startsWith('/cms/views/')) {
      views.pop();
      return route.fulfill({ status: 204 });
    }
    if (p !== '/cms/bulk') return route.fulfill({ json: { items: [] } });
    const body = route.request().postDataJSON() as Body;
    sent.push(body);
    const before = (r: { kind: string; id: string }) => {
      const x = rows.find((y) => y.id === r.id);
      return { ...r, workflow: x?.workflow, assigneeId: null, tags: x?.tags ?? [] };
    };
    const bad = body.action === 'workflow' && body.to === 'published';
    return route.fulfill({
      json: {
        done: body.refs.filter((r) => !bad || r.id === 'numune-1').map(before),
        failed: body.refs.filter((r) => bad && r.id !== 'numune-1').map((r) => ({ ...r, title: 'Nümunə şeir', code: 'invalid', message: 'cannot move from in_review to published' })),
        undo: !bad,
      },
    });
  });
  return sent;
}
const pick = (page: Page, title: string) => page.getByRole('checkbox', { name: `Seç: ${title}`, exact: true });

for (const width of [1440, 768, 390]) {
  test(`choosing rows at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    await stub(page);
    await page.goto('/cms/material');
    const top = async () => (await page.locator('.cms-list').boundingBox())?.y ?? 0;
    const was = await top();
    await pick(page, 'Nümunə aşıq').check();
    if (width >= 1024) expect(await top()).toBe(was);
    await pick(page, 'Nümunə şeir').check();
    const bar = page.getByRole('toolbar');
    await expect(bar).toContainText('2 seçilib');
    await axe(page);
    await shot(page, `c2-secim-${String(width)}`);
    await bar.getByRole('button', { name: 'Etiket' }).click();
    await expect(page.getByRole('menuitemcheckbox', { name: 'yoxla' })).toHaveAttribute('aria-checked', 'false');
    await axe(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await shot(page, `c2-secim-etiket-${String(width)}`);
  });
}

test('a stage for several; what stayed is listed with the reason and stays chosen', async ({ page }) => {
  const sent = await stub(page);
  await page.goto('/cms/material');
  await pick(page, 'Nümunə aşıq').check();
  await pick(page, 'Nümunə şeir').check();
  await page.getByRole('toolbar').getByRole('button', { name: 'Status' }).click();
  await page.getByRole('menuitem', { name: 'Dərc olunub' }).click();
  await expect(page.locator('.cms-toast p')).toHaveText('«Nümunə aşıq» Dərc olunub mərhələsinə keçdi');
  await expect(page.getByRole('button', { name: 'Geri al' })).toHaveCount(0);
  await expect(page.locator('.cms-failed li')).toHaveText('Nümunə şeir — «Elmi yoxlama» mərhələsindən «Dərc olunub» mərhələsinə keçmək olmaz.');
  await expect(pick(page, 'Nümunə şeir')).toBeChecked();
  await expect(pick(page, 'Nümunə aşıq')).not.toBeChecked();
  expect(sent[0]).toEqual({ action: 'workflow', to: 'published', refs: [{ kind: 'ashiq', id: 'numune-1' }, { kind: 'poem', id: 'numune-2' }] });
  await axe(page);
});

test('assign and tag, then «Geri al» brings back each item its own state', async ({ page }) => {
  const sent = await stub(page);
  await page.goto('/cms/material');
  await page.getByRole('checkbox', { name: 'Bu səhifədəkiləri seç (12)' }).check();
  await page.getByRole('toolbar').getByRole('button', { name: 'Məsul' }).click();
  await page.getByRole('menuitem', { name: 'Nigar M.' }).click();
  await expect(page.locator('.cms-toast p')).toHaveText('12 material — məsul: Nigar M.');
  expect(sent[0]).toMatchObject({ action: 'assign', assigneeId: 'u2' });
  await expect(page.getByRole('toolbar')).toHaveCount(0);

  await pick(page, 'Nümunə aşıq').check();
  await pick(page, 'Nümunə hava').check();
  await page.getByRole('toolbar').getByRole('button', { name: 'Etiket' }).click();
  await page.getByRole('textbox', { name: /Yeni etiket/ }).fill('bayram');
  await page.keyboard.press('Enter');
  await expect(page.locator('.cms-toast p').last()).toHaveText('2 material — «bayram» etiketi əlavə olundu');
  await page.getByRole('button', { name: 'Geri al' }).last().click();
  await expect(page.locator('.cms-toast p').last()).toHaveText('Dəyişiklik geri alındı');
  expect(sent.slice(-2)).toEqual([
    { action: 'tags', set: ['yoxla'], refs: [{ kind: 'ashiq', id: 'numune-1' }] },
    { action: 'tags', set: [], refs: [{ kind: 'hava', id: 'numune-3' }] },
  ]);
});

test('everything under the filter: the server takes the set, «Geri al» gives it back', async ({ page }) => {
  await stub(page);
  const sent: Record<string, unknown>[] = [];
  const many = Array.from({ length: 230 }, (_, i) => ({ kind: 'publication', id: `x-${String(i)}` }));
  await page.route('**/api/v1/cms/items?*', (r) => r.fulfill({ json: { items: rows, total: 230, page: 1, pageSize: 50, counts: { publication: 230 } } }));
  await page.route('**/api/v1/cms/bulk', (r) => {
    const body = r.request().postDataJSON() as Record<string, unknown> & { refs?: typeof many };
    sent.push(body);
    const now = body.refs ?? many.slice(0, 200);
    return r.fulfill({ json: { done: now.map((x) => ({ ...x, workflow: 'draft', assigneeId: null, tags: [] })), failed: [], undo: true, ...(body.filter === undefined ? {} : { rest: many.slice(200) }) } });
  });
  await page.goto('/cms/material?workflow=draft');
  await page.getByRole('checkbox', { name: 'Bu səhifədəkiləri seç (12)' }).check();
  const bar = page.getByRole('toolbar');
  await expect(bar).toContainText('12 seçilib');
  await bar.getByRole('button', { name: 'Hamısını seç (230)' }).click();
  await expect(bar).toContainText('Süzgəcə uyğun hamısı seçilib: 230');
  await axe(page);
  await shot(page, 'c10-hamisi-1280');
  await bar.getByRole('button', { name: 'Zibil qutusuna at' }).click();
  await expect(page.locator('.cms-toast p')).toHaveText('230 material zibil qutusuna atıldı');
  expect(sent[0]).toEqual({ action: 'trash', filter: 'workflow=draft' });
  expect(sent[1]).toEqual({ action: 'trash', refs: many.slice(200) });
  await page.getByRole('button', { name: 'Geri al' }).click();
  await expect(page.locator('.cms-toast p')).toHaveText('Dəyişiklik geri alındı');
  expect(sent.slice(2).map((b) => [b.action, (b.refs as unknown[]).length])).toEqual([['restore', 200], ['restore', 30]]);
});

test('to the trash and back', async ({ page }) => {
  const sent = await stub(page);
  await page.goto('/cms/material');
  await pick(page, 'Nümunə hava').check();
  await page.getByRole('toolbar').getByRole('button', { name: 'Zibil qutusuna at' }).click();
  await expect(page.locator('.cms-toast p')).toHaveText('«Nümunə hava» zibil qutusuna atıldı');
  await page.getByRole('button', { name: 'Geri al' }).click();
  await expect(page.locator('.cms-toast p')).toHaveText('Dəyişiklik geri alındı');
  expect(sent.at(-1)).toEqual({ action: 'restore', refs: [{ kind: 'hava', id: 'numune-3' }] });
});

test('a content editor has no publishing stages and no trash', async ({ page }) => {
  await stub(page, 'content_editor');
  await page.goto('/cms/material');
  await pick(page, 'Nümunə hava').check();
  const bar = page.getByRole('toolbar');
  await expect(bar.getByRole('button', { name: 'Zibil qutusuna at' })).toHaveCount(0);
  await bar.getByRole('button', { name: 'Status' }).click();
  await expect(page.getByRole('menuitem')).toHaveText(['Qaralama', 'Redaktədə', 'Elmi yoxlama']);
});

test('views: ready ones, saving, opening, deleting', async ({ page }) => {
  await stub(page);
  await page.goto('/cms/material');
  const menu = page.getByRole('button', { name: /Görünüşlər/ });
  await menu.click();
  await expect(page.getByRole('textbox', { name: /filtr seçin/ })).toBeDisabled();
  await page.getByRole('menuitemradio', { name: 'Elmi yoxlama gözləyənlər' }).click();
  await expect(page).toHaveURL(/\?workflow=in_review$/);
  await menu.click();
  await page.getByRole('textbox', { name: /Bu görünüşü saxla/ }).fill('Yoxlama');
  await page.keyboard.press('Enter');
  await expect(page.locator('.cms-toast p')).toHaveText('«Yoxlama» görünüşü saxlanıldı');
  await page.goto('/cms/material');
  await menu.click();
  await axe(page);
  await shot(page, 'c2-gorunusler-1280');
  await page.getByRole('menuitemradio', { name: 'Yoxlama', exact: true }).click();
  await expect(page).toHaveURL(/\?workflow=in_review$/);
  await menu.click();
  await page.getByRole('menuitem', { name: '«Yoxlama» görünüşünü sil' }).click();
  await expect(page.locator('.cms-toast p')).toHaveText('«Yoxlama» görünüşü silindi');
  await expect(page.getByRole('button', { name: 'Geri al' })).toBeVisible();
});
