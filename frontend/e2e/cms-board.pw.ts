import { expect, test, type Page } from '@playwright/test';
import { axe, board, dashboard, editors, session, shot } from './cmsRows';

// The board of mockup V2Lovhe: a card dragged into the next stage, the
// buttons that do the same, what a stage does not take, «Geri al».
async function open(page: Page, sent: unknown[], refuse = false) {
  await page.route('**/api/v1/cms/**', async (route) => {
    const p = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (p === '/cms/session') return route.fulfill({ json: session });
    if (p === '/cms/dashboard') return route.fulfill({ json: { ...dashboard, dashboard: { ...dashboard.dashboard, workflow: { in_review: 4 } } } });
    if (p === '/cms/editors') return route.fulfill({ json: { ...editors, editors: editors.editors.map((e) => (e.id === 'u1' ? { ...e, name: 'Nümunə Redaktor' } : e)) } });
    if (p === '/cms/board') return route.fulfill({ json: board() });
    if (p.endsWith('/workflow')) {
      sent.push([p, route.request().postDataJSON()]);
      if (refuse) return route.fulfill({ status: 422, json: { error: { code: 'validation', message: 'cannot publish: fill rights' } } });
      return route.fulfill({ json: { nextStates: ['draft', 'in_edit', 'in_review'] } });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto('/cms/panel');
}
const col = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

for (const [width, height] of [[1440, 1000], [1024, 900], [390, 844], [320, 700]] as const) {
  test(`the board ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, []);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(', Nümunə');
    await expect(page.getByText('2 nəfər indi onlayn')).toBeVisible();
    await expect(col(page, 'Elmi yoxlama')).toContainText('4 gündür gözləyir');
    await expect(col(page, 'Redaktədə')).toContainText('70% hazır · 2 şərh');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await axe(page);
    await shot(page, `c9-lovhe-${String(width)}`);
    if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/c9-lovhe-full-${String(width)}.png`, fullPage: true });
  });
}

test('a card is dragged into the next stage and taken back', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const sent: unknown[] = [];
  await open(page, sent);
  const card = page.getByText('Nümunə şeir…');
  const from = await card.boundingBox();
  const drag = async (to: string) => {
    const target = await col(page, to).boundingBox();
    if (!from || !target) throw new Error('no box');
    await page.mouse.move(from.x + 5, from.y + 5);
    await page.mouse.down();
    await page.mouse.move(from.x + 40, from.y + 30, { steps: 4 });
    await page.mouse.move(target.x + 100, target.y + 60, { steps: 8 });
  };
  // Two stages on: not taken, and the page has not moved to the material.
  await drag('Elmi yoxlama');
  await expect(col(page, 'Redaktədə')).toContainText('Buraya buraxın');
  await page.mouse.up();
  await expect(page.getByText('Buraya buraxın')).toHaveCount(0);
  expect(sent).toEqual([]);
  await expect(page).toHaveURL(/panel$/);

  await drag('Redaktədə');
  await shot(page, 'c9-lovhe-surukle-1440');
  await page.mouse.up();
  await expect(page.locator('.cms-toast')).toContainText('«Nümunə şeir…» Redaktədə mərhələsinə keçdi');
  expect(sent).toEqual([['/cms/items/poem/numune-seir/workflow', { to: 'in_edit' }]]);
  await shot(page, 'c9-lovhe-kecdi-1440');
  await page.getByRole('button', { name: 'Geri al' }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toEqual(['/cms/items/poem/numune-seir/workflow', { to: 'draft' }]);
});

test('the same by keyboard, and a refusal says why', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const sent: unknown[] = [];
  await open(page, sent, true);
  await page.getByRole('button', { name: 'Mərhələni dəyiş: Nümunə hava' }).focus();
  await page.keyboard.press('Enter');
  await axe(page);
  await page.getByRole('button', { name: /Dərcə hazır/ }).press('Enter');
  await expect(page.locator('.cms-toast.bad')).toContainText('«Nümunə hava»:');
  expect(sent).toEqual([['/cms/items/hava/numune-hava/workflow', { to: 'approved' }]]);
  await expect(col(page, 'Elmi yoxlama')).toContainText('Nümunə hava');
  await page.getByRole('button', { name: 'Dərc et' }).click();
  await expect.poll(() => sent[1]).toEqual(['/cms/items/place/numune-kend/workflow', { to: 'published' }]);
});

test('the filters ask the server', async ({ page }) => {
  await open(page, []);
  const asked = page.waitForRequest((r) => r.url().endsWith('/cms/board?late=1'));
  await page.getByRole('button', { name: 'Gecikənlər' }).click();
  await asked;
  await expect(page.getByRole('button', { name: 'Gecikənlər' })).toHaveAttribute('aria-pressed', 'true');
});
