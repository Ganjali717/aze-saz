// «Şəcərə» (EM 24.12): a link is made by dragging and by the keyboard, needs
// a source, and what the texts suggest waits for a person.
import { expect, test, type Page } from '@playwright/test';
import { axe } from './cmsRows';
import { stub } from './cmsStub';

const shots = process.env.SHOTS_DIR ?? 'test-results';
const open = async (page: Page, width: number) => {
  await page.setViewportSize({ width, height: 900 });
  await stub(page);
  await page.goto('/cms/secere');
  await expect(page.getByRole('heading', { level: 1, name: 'Şəcərə' })).toBeVisible();
};
const sent = (page: Page, method: string, path: string) => page.waitForRequest((r) => r.method() === method && r.url().endsWith(`/cms/lineage${path}`));
const middle = async (of: ReturnType<Page['locator']>) => {
  const b = await of.boundingBox();
  if (!b) throw new Error('not on the screen');
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

const nodeOf = (page: Page) => (n: number) => page.getByRole('treeitem', { name: new RegExp(`Nümunə aşıq ${String(n)}\\b`) });
const dragOn = (page: Page) => async (from: { x: number; y: number }, to: { x: number; y: number }) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
};

test('by the mouse: one onto another makes a link, onto an empty place fixes the row', async ({ page }) => {
  await open(page, 1440);
  const node = nodeOf(page);
  const drag = dragOn(page);
  await drag(await middle(node(3)), await middle(node(4)));
  await expect(page.locator('.cms-tree-ghost')).toContainText('Nümunə aşıq 3 — Nümunə aşıq 4');
  await page.screenshot({ path: `${shots}/c13-secere-surukle-1440.png` });
  await page.mouse.up();
  const form = page.getByRole('form', { name: 'Əlaqə əlavə et' });
  await expect(form.getByText('Nümunə aşıq 3')).toBeVisible();
  await expect(form.getByText('Nümunə aşıq 4')).toBeVisible();
  await expect(form.getByRole('button', { name: 'Yadda saxla' })).toBeDisabled(); // no source yet
  await form.getByRole('combobox', { name: 'Mənbə *' }).fill('kitab');
  await form.getByRole('option', { name: /Nümunə kitab/ }).click();
  await form.getByLabel('Səhifə').fill('s. 40');
  await form.getByLabel('Ehtimal').check();
  const post = sent(page, 'POST', '/links');
  await form.getByRole('button', { name: 'Yadda saxla' }).click();
  expect((await post).postDataJSON()).toEqual({ id: '', type: 'teacher_of', from: 'ashiq-3', to: 'ashiq-4', sourceId: 'source-1', page: 's. 40', status: 'checking', note: null, years: null });

  // From the list of those without links. The saved form closes first and the
  // page scrolls back: the places are measured after that.
  await expect(page.getByText('Qaralama saxlanıldı')).toBeVisible();
  await expect(form).toHaveCount(0);
  await drag(await middle(page.getByRole('button', { name: /^Nümunə aşıq 6/ })), await middle(node(1)));
  await page.mouse.up();
  await expect(form.getByText('Nümunə aşıq 6')).toBeVisible();
  await form.getByRole('button', { name: 'Yerlərini dəyiş' }).click();
  await expect(form.locator('.cms-tree-end b').first()).toHaveText('Nümunə aşıq 1');
  await form.getByRole('button', { name: 'Ləğv et' }).click();

  const at = await middle(node(3));
  await drag(at, { x: at.x, y: at.y + 90 });
  const pins = sent(page, 'PUT', '/pins');
  await page.mouse.up();
  const { pins: put } = (await pins).postDataJSON() as { pins: Record<string, number> };
  expect(Object.keys(put)).toEqual(['ashiq-3']);
  expect(put['ashiq-3']).toBeGreaterThan(1.5);

  // The link itself opens; the preview has only what the site will show.
  await page.locator('.line-grip').first().click({ force: true });
  await expect(page.getByRole('form', { name: 'Əlaqəni düzəlt' })).toBeVisible();
  await page.getByRole('button', { name: 'Saytda necə görünəcək' }).click();
  await expect(page.getByRole('heading', { name: 'Saytda necə görünəcək' })).toBeVisible();
  await expect(page.getByRole('treeitem')).toHaveCount(4);
  await page.getByRole('button', { name: 'Düzəlişə qayıt' }).click();
  await expect(page.getByRole('treeitem')).toHaveCount(4);
});

test('a slow answer does not close the form opened meanwhile', async ({ page }) => {
  await open(page, 1440);
  let answer = () => {};
  const held = new Promise<void>((ok) => { answer = ok; });
  await page.route('**/cms/lineage/links', async (r) => { await held; await r.fulfill({ json: { id: 'd9' } }); });
  await page.getByRole('region', { name: /^Təkliflər/ }).getByRole('button', { name: 'Bax və qəbul et' }).click();
  await page.getByRole('button', { name: 'Qəbul et', exact: true }).click();
  await page.getByRole('button', { name: '+ Əlaqə əlavə et' }).click();
  const form = page.getByRole('form', { name: 'Əlaqə əlavə et' });
  await form.getByLabel('Səhifə').fill('s. 5');
  answer();
  await expect(page.getByText('Qaralama saxlanıldı')).toBeVisible();
  await expect(form.getByLabel('Səhifə')).toHaveValue('s. 5');
});

test('an answer that comes during a drag moves nothing under the pointer', async ({ page }) => {
  await open(page, 1440);
  let answer = () => {};
  const held = new Promise<void>((ok) => { answer = ok; });
  await page.route('**/cms/lineage/links', async (r) => { await held; await r.fulfill({ json: { id: 'd9' } }); });
  const node = nodeOf(page);
  const drag = dragOn(page);
  await drag(await middle(node(3)), await middle(node(4)));
  await page.mouse.up();
  const form = page.getByRole('form', { name: 'Əlaqə əlavə et' });
  await form.getByRole('combobox', { name: 'Mənbə *' }).fill('kitab');
  await form.getByRole('option', { name: /Nümunə kitab/ }).click();
  await form.getByRole('button', { name: 'Yadda saxla' }).click();

  // As far down as the tree is still seen: without the form the page would
  // end above this place, and that is the jump.
  const scroll = () => page.evaluate(() => document.scrollingElement?.scrollTop ?? 0);
  await page.evaluate(() => { document.scrollingElement?.scrollTo(0, 250); });
  await expect.poll(scroll).toBe(250);
  const at = await middle(node(2));
  await drag(await middle(node(4)), at);
  const answered = page.waitForResponse('**/cms/lineage/links');
  answer();
  await answered;
  await page.waitForTimeout(300); // what would have moved, has moved
  expect(await scroll()).toBe(250);
  expect(await middle(node(2))).toEqual(at);
  await expect(page.locator('.cms-tree-ghost')).toContainText('Nümunə aşıq 4 — Nümunə aşıq 2');
  await page.mouse.up();
  // The new link stays open when the earlier answer is taken in.
  await expect(page.getByText('Qaralama saxlanıldı')).toBeVisible();
  await expect(form.locator('.cms-tree-end b')).toHaveText(['Nümunə aşıq 4', 'Nümunə aşıq 2']);
});

test('publishing waits for what is still being saved', async ({ page }) => {
  await open(page, 1440);
  let answer = () => {};
  const held = new Promise<void>((ok) => { answer = ok; });
  const order: string[] = [];
  await page.route('**/cms/lineage/pins', async (r) => { await held; order.push('pins'); await r.fulfill({ status: 204 }); });
  page.on('request', (r) => { if (r.url().endsWith('/lineage/publish')) order.push('publish'); });
  await page.getByRole('treeitem', { name: /Nümunə aşıq 2\b/ }).press('Enter');
  await page.getByRole('button', { name: 'Aşağı' }).press('Enter');
  await page.getByRole('button', { name: /^Dərc et/ }).press('Enter');
  await page.getByRole('button', { name: 'Bəli, dərc et' }).press('Enter');
  await page.waitForTimeout(500); // time enough to overtake, were it possible
  expect(order).toEqual([]);
  answer();
  await expect(page.getByText('Şəcərə dərc olundu')).toBeVisible();
  expect(order).toEqual(['pins', 'publish']);
});

test('by the keyboard alone: choose, add a pupil, move, publish', async ({ page }) => {
  await open(page, 1440);
  const one = page.getByRole('treeitem', { name: /Nümunə aşıq 1\b/ });
  await one.focus();
  await page.keyboard.press('Enter');
  const card = page.getByRole('region', { name: 'Nümunə aşıq 1' });
  await card.getByRole('button', { name: 'Şəyird əlavə et' }).press('Enter');
  const form = page.getByRole('form', { name: 'Əlaqə əlavə et' });
  await expect(form.getByLabel('Əlaqənin növü')).toBeFocused();
  await form.getByRole('combobox', { name: 'Şəyird' }).focus();
  await expect(form.locator('[role=listbox] [role=option]').first()).toBeVisible();
  await page.keyboard.press('Enter');
  await form.getByRole('combobox', { name: 'Mənbə *' }).focus();
  await expect(form.getByRole('option', { name: /Nümunə kitab/ })).toBeVisible();
  await page.keyboard.press('Enter');
  const post = sent(page, 'POST', '/links');
  await form.getByRole('button', { name: 'Yadda saxla' }).press('Enter');
  expect((await post).postDataJSON()).toMatchObject({ from: 'ashiq-1', sourceId: 'source-1', status: 'confirmed' });
  await expect(form).toBeHidden();

  await page.getByRole('treeitem', { name: /Nümunə aşıq 2\b/ }).press('Enter');
  const put = sent(page, 'PUT', '/pins');
  await page.getByRole('button', { name: 'Aşağı' }).press('Enter');
  expect(Object.keys(((await put).postDataJSON() as { pins: object }).pins)).toEqual(['ashiq-2']);

  await page.getByRole('button', { name: /^Dərc et/ }).press('Enter');
  await expect(page.getByRole('button', { name: 'Bəli, dərc et' })).toBeFocused();
  const publish = sent(page, 'POST', '/publish');
  await page.keyboard.press('Enter');
  await publish;
  await expect(page.getByText('Şəcərə dərc olundu')).toBeVisible();
});

for (const width of [1440, 768, 390]) {
  test(`the screen ${String(width)}: suggestions, warnings, versions`, async ({ page }) => {
    await open(page, width);
    const found = page.getByRole('region', { name: /^Təkliflər/ });
    await expect(found.getByText('Nümunə aşıq 2-nin şəyirdi olub.')).toBeVisible();
    await expect(page.getByRole('region', { name: /^Xəbərdarlıqlar/ }).getByText('Mənbəsi yoxdur')).toBeVisible();
    await page.screenshot({ path: `${shots}/c13-secere-${String(width)}.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await axe(page);
    await found.getByRole('button', { name: 'Bax və qəbul et' }).click();
    const form = page.getByRole('form', { name: 'Əlaqəni düzəlt' });
    await expect(form.getByText('Nümunə aşıq 2-nin şəyirdi olub.')).toBeVisible();
    await axe(page);
    const post = sent(page, 'POST', '/links');
    await form.getByRole('button', { name: 'Qəbul et' }).click();
    expect((await post).postDataJSON()).toMatchObject({ id: 'd2', from: 'ashiq-2', to: 'ashiq-5' });
    const drop = sent(page, 'DELETE', '/links/d2');
    await found.getByRole('button', { name: /^Rədd et/ }).click();
    await drop;
    const back = sent(page, 'POST', '/versions/1/restore');
    await page.getByRole('button', { name: 'Qaytar: Versiya 1' }).click();
    await back;
  });
}
