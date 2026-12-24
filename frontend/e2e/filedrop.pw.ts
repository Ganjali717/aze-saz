import { expect, test, type Locator, type Page } from '@playwright/test';
import { axe, board, dashboard, editors, session, shot } from './cmsRows';

// The one file zone (EM 23.12): select, drag and drop, remove, errors,
// keyboard; no native «Choose File» anywhere.
async function stub(page: Page, jobs: string[] = []) {
  await page.route('**/api/v1/cms/**', async (route) => {
    const p = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (p === '/cms/session') return route.fulfill({ json: session });
    if (p === '/cms/dashboard') return route.fulfill({ json: dashboard });
    if (p === '/cms/board') return route.fulfill({ json: board() });
    if (p === '/cms/editors') return route.fulfill({ json: editors });
    if (p.endsWith('/team')) return route.fulfill({ json: { comments: [], here: [], plan: null } });
    if (p === '/cms/import') return route.fulfill({ json: { rows: [{ line: 2, kind: 'poem', id: 'a', title: 'Nümunə', status: 'create', changes: [] }], total: 1 } });
    if (p === '/cms/items/media/m1') {
      return route.fulfill({
        json: {
          kind: 'media', id: 'm1', workflow: 'draft', updatedAt: '2026-12-21T10:00:00Z', fields: { slug: 'm1', title: 'Nümunə səs', kind: 'audio', type: 'ifa' }, relations: [], nextStates: [],
          editorial: { sourceStatus: 'checking', rights: 'open', editorNote: null, sourceIds: [], isSample: true },
        },
      });
    }
    if (p === '/cms/media/m1/file') return route.fulfill({ status: 202, json: {} });
    if (p === '/cms/media/m1/job') return route.fulfill({ json: { job: jobs.length ? { status: jobs.length > 1 ? jobs.shift() : jobs[0], updatedAt: '' } : undefined, files: [] } });
    return route.fulfill({ json: { items: [], nextCursor: null, counts: {} } });
  });
}
async function dropFile(zone: Locator, name: string, type: string, only?: 'over') {
  await zone.evaluate((el, [n, ty, step]) => {
    const data = new DataTransfer();
    data.items.add(new File(['kind;slug\n'], n ?? '', { type: ty }));
    el.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: data }));
    if (step !== 'over') el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
  }, [name, type, only]);
}
async function openImport(page: Page) {
  await page.goto('/cms/material');
  await page.getByRole('button', { name: /İxrac/ }).click();
  await page.getByRole('menuitem', { name: 'CSV-dən idxal et…' }).click();
  return page.getByRole('dialog');
}

for (const width of [1440, 390]) {
  test(`states of the zone at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    await stub(page);
    const dialog = await openImport(page);
    const zone = dialog.locator('.filedrop');
    await expect(zone).toContainText('Faylı bura sürükləyin və ya seçin');
    await expect(zone).toContainText('CSV · 5 MB-a qədər');
    // The browser's own button is not to be seen.
    const native = await dialog.locator('input[type=file]').boundingBox();
    expect(native?.width).toBeLessThanOrEqual(1);
    await axe(page);
    await shot(page, `filedrop-bos-${String(width)}`);

    await dropFile(zone, 'a.csv', 'text/csv', 'over');
    await expect(zone).toHaveClass(/over/);
    await expect(zone).toContainText('Buraxın');
    await axe(page);
    await shot(page, `filedrop-ustunde-${String(width)}`);

    await dropFile(zone, 'sekil.svg', 'image/svg+xml');
    await expect(dialog.getByRole('alert')).toHaveText('«sekil.svg»: bu fayl növü qəbul olunmur. Olar: CSV.');
    await expect(zone).toHaveClass(/bad/);
    await expect(dialog.locator('input[type=file]')).toHaveAttribute('aria-invalid', 'true');
    await expect(dialog.locator('input[type=file]')).toHaveAccessibleDescription(/bu fayl növü qəbul olunmur/);
    await axe(page);
    await shot(page, `filedrop-xeta-${String(width)}`);

    await dropFile(zone, 'cox-uzun-adli-seirler-siyahisi-2026-dekabr-son-versiya.csv', 'text/csv');
    const chip = dialog.getByRole('listitem');
    await expect(chip).toContainText('hazırdır');
    const [outer, inner] = [await zone.boundingBox(), await chip.boundingBox()];
    expect((inner?.x ?? 0) + (inner?.width ?? 0)).toBeLessThanOrEqual((outer?.x ?? 0) + (outer?.width ?? 0));
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    await expect(zone).toContainText('Başqa fayl seç');
    await expect(dialog.getByRole('button', { name: 'Tətbiq et (1)' })).toBeVisible();
    await axe(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await shot(page, `filedrop-secilib-${String(width)}`);

    await chip.getByRole('button', { name: /faylını sil/ }).click();
    await expect(chip).toHaveCount(0);
    await expect(dialog.locator('input[type=file]')).toBeFocused();
    await expect(dialog.getByRole('button', { name: /Tətbiq et/ })).toHaveCount(0);
  });
}

test('click anywhere in the zone, Enter and Space open the picker', async ({ page }) => {
  await stub(page);
  const dialog = await openImport(page);
  const input = dialog.locator('input[type=file]');
  for (const open of [
    () => dialog.locator('.filedrop-zone').click({ position: { x: 8, y: 8 } }),
    () => dialog.getByText('Fayl seç', { exact: true }).click(),
    async () => { await input.focus(); await page.keyboard.press('Enter'); },
    async () => { await input.focus(); await page.keyboard.press('Space'); },
  ]) {
    const picker = page.waitForEvent('filechooser');
    await open();
    expect((await picker).isMultiple()).toBe(false);
  }
  // A visible ring for the hidden input.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  expect(await dialog.locator('.filedrop').evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
});

test('a media file: progress, checking, ready; an empty one is refused', async ({ page }) => {
  await stub(page, ['processing', 'processing', 'ready']);
  await page.goto('/cms/material/media/m1');
  const panel = page.locator('.filedrop-box');
  const input = panel.locator('input[type=file]');
  await input.setInputFiles({ name: 'bos.mp3', mimeType: 'audio/mpeg', buffer: Buffer.alloc(0) });
  await expect(panel.getByRole('alert')).toHaveText('«bos.mp3» boş fayldır.');
  await input.setInputFiles({ name: 'saz.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('ID3') });
  await expect(panel.locator('.filedrop-status')).toHaveText('hazırdır', { timeout: 15_000 });
  await axe(page);
});
