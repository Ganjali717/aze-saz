import { expect, test } from '@playwright/test';
import { axe, shot } from './cmsRows';
import { newsDoc, stub } from './cmsStub';


for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`editor ${String(width)}: a date is marked «naməlum»`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await stub(page);
    await page.goto('/cms/material/news/news-numune');
    const mark = page.getByRole('checkbox', { name: 'Tarix: Naməlum' });
    const date = page.getByLabel('Tarix', { exact: true });
    await date.fill('2026');
    await mark.focus();
    await page.keyboard.press('Space');
    await expect(mark).toBeChecked();
    await expect(date).toHaveValue('');
    await shot(page, `c3-redaktor-${String(width)}`);
    await axe(page);
    await date.fill('2026-12-23');
    await expect(mark).not.toBeChecked();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`editor ${String(width)}: Nigar changed the same field`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await stub(page);
    const item = '**/api/v1/cms/items/news/news-numune';
    const theirs = { ...newsDoc, rev: 5, fields: { ...newsDoc.fields, title: 'Nigarın başlığı' } };
    let stale = false;
    await page.route(item, (route) => {
      if (route.request().method() === 'GET') return route.fulfill({ json: stale ? theirs : newsDoc });
      stale = true;
      return route.fulfill({ status: 409, json: { error: { code: 'stale', message: 'x' } } });
    });
    await page.route(`${item}/versions`, (route) => route.fulfill({ json: { items: [{ n: 2, action: 'item_updated', actorEmail: 'nigar.m@example.az', savedAt: '2026-12-23T10:00:00Z' }] } }));
    await page.goto('/cms/material/news/news-numune');
    await page.getByLabel('Başlıq', { exact: true }).fill('Mənim başlığım');
    const clash = page.locator('.cms-clash');
    await expect(clash).toContainText('Nigar M. bu materialı dəyişib. Siz də eyni sahələri dəyişmisiniz: Başlıq.');
    await clash.getByRole('button', { name: 'Müqayisə et' }).click();
    await expect(clash.locator('dd').first()).toContainText('Nigarın başlığı');
    await shot(page, `c3-toqqusma-${String(width)}`);
    await axe(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}

// The long text (mockup V2Redaktor): «/» menu, media, footnote, link.
for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`rich text ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await stub(page);
    let sent: { fields: { body: string; rich: { body: unknown } } } | undefined;
    await page.route('**/api/v1/cms/items/news/news-numune', async (route) => {
      if (route.request().method() === 'GET') return route.fulfill({ json: newsDoc });
      sent = route.request().postDataJSON() as typeof sent;
      return route.fulfill({ json: { ...newsDoc, rev: 2, fields: { ...newsDoc.fields, ...sent?.fields } } });
    });
    await page.goto('/cms/material/news/news-numune');
    const text = page.getByRole('textbox', { name: 'Mətn', exact: true });
    await expect(text).toHaveText('Mətn');
    await text.click();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('/şe');
    const menu = page.getByRole('listbox', { name: 'Blok əlavə et' });
    await expect(menu.getByRole('option').first()).toContainText('Şeir bloku');
    await shot(page, `c3-metn-menyu-${String(width)}`);
    await axe(page);
    await page.keyboard.press('Enter');
    await expect(menu).toHaveCount(0);
    await page.keyboard.type('Dağlar, səndə nə var');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Durnalar ötüb gələndə');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter'); // the empty line leaves the stanza
    await page.keyboard.type('Mənbə');

    await page.getByRole('button', { name: 'Haşiyə / mənbə' }).click();
    const ask = page.getByRole('dialog');
    await ask.getByRole('combobox').fill('kitab');
    await ask.getByRole('option').first().click();
    await ask.getByLabel('Qeyd (səhifə, izah)').fill('s. 5');
    await shot(page, `c3-metn-hasiye-${String(width)}`);
    await axe(page);
    await ask.getByRole('button', { name: 'Əlavə et' }).click();
    await expect(text.locator('.cms-rich-note')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await page.keyboard.type('/foto');
    await expect(menu).toHaveCount(0); // no such block
    for (let i = 0; i < 5; i++) await page.keyboard.press('Backspace');
    await page.keyboard.type('/şək');
    await page.keyboard.press('Enter');
    await ask.getByRole('option').first().click();
    await expect(text.locator('.cms-rich-media')).toContainText('Nümunə foto');
    await text.getByLabel('Şəkilaltı yazı').fill('Köhnə saz');

    await page.getByRole('button', { name: 'Keçid', exact: true }).click();
    await ask.getByLabel('Keçid').fill('javascript:alert(1)');
    await ask.getByRole('button', { name: 'Əlavə et' }).click();
    await expect(ask.getByRole('alert')).toBeVisible();
    await ask.getByRole('button', { name: 'Ləğv et' }).click();

    await expect(page.locator('.cms-save')).toHaveText('✓ Yadda saxlanıldı');
    expect(sent?.fields.body).toBe('Mətn\n\nDağlar, səndə nə var\nDurnalar ötüb gələndə\n\nMənbə');
    expect(sent?.fields.rich.body).toMatchObject({ type: 'doc', content: [
      { type: 'paragraph' },
      { type: 'stanza', content: [{ type: 'text' }, { type: 'hardBreak' }, { type: 'text' }] },
      { type: 'paragraph', content: [{ type: 'text' }, { type: 'footnote', attrs: { sourceId: 'source-1', text: 's. 5' } }] },
      { type: 'media', attrs: { id: 'media-1', size: 'normal', caption: 'Köhnə saz' } },
    ] });
    await text.scrollIntoViewIfNeeded();
    await shot(page, `c3-metn-${String(width)}`);
    await axe(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}
