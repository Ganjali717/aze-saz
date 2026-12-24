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
    // The text has the focus at once: the next key must not be lost.
    const back = await ask.getByRole('button', { name: 'Əlavə et' }).evaluate((b) => { (b as HTMLElement).click(); return document.activeElement?.getAttribute('aria-label'); });
    expect(back).toBe('Mətn');
    await expect(text.locator('.cms-rich-note')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await page.keyboard.type('/foto');
    await expect(menu).toHaveCount(0); // no such block
    for (let i = 0; i < 5; i++) await page.keyboard.press('Backspace');
    await page.keyboard.type('/şək');
    // At once, before the menu can be drawn.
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

// The site beside the editor: the real public page, drawn from what is
// typed, in a frame as wide as a phone or a computer.
test('the live preview follows the typing and leaves the page alone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await stub(page);
  // Saves for real: the answer is what was sent.
  let rev = 1;
  await page.route('**/api/v1/cms/items/news/news-numune', async (route) => {
    if (route.request().method() !== 'PUT') return route.fallback();
    const sent = route.request().postDataJSON() as Partial<typeof newsDoc>;
    return route.fulfill({ json: { ...newsDoc, ...sent, rev: ++rev } });
  });
  await page.goto('/cms/material/news/news-numune');
  const title = await page.title();
  const box = page.locator('.cms-preview');
  const inBox = async () => ((await page.locator('iframe').boundingBox())?.width ?? 0) <= ((await box.boundingBox())?.width ?? 0);
  const site = page.frameLocator('iframe');
  await expect(site.getByRole('heading', { level: 1, includeHidden: true })).toHaveText('Nümunə xəbər');
  await page.getByLabel('Başlıq', { exact: true }).fill('Yeni başlıq');
  await expect(site.getByRole('heading', { level: 1, includeHidden: true })).toHaveText('Yeni başlıq');
  const text = page.getByRole('textbox', { name: 'Mətn', exact: true });
  await text.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Control+b');
  await page.keyboard.type(' qalın');
  await expect(site.locator('.rich strong')).toHaveText('qalın');
  expect(await site.locator('body').evaluate(() => window.innerWidth)).toBe(390);
  expect(await inBox()).toBe(true);
  await shot(page, 'c3-v2redaktor-1440');
  await axe(page);
  await page.getByRole('button', { name: 'Kompüter' }).click();
  expect(await site.locator('body').evaluate(() => window.innerWidth)).toBe(1280);
  expect(await inBox()).toBe(true);
  await expect(site.locator('.rich strong')).toHaveText('qalın');
  await shot(page, 'c3-v2redaktor-komputer-1440');
  // Its title and meta tags stay out of the CMS.
  expect(await page.title()).toBe(title);
  await page.getByRole('button', { name: 'Önizləmə' }).click();
  await expect(page.locator('iframe')).toHaveCount(0);
  expect(errors).toEqual([]);
});

for (const width of [1024, 768, 390]) {
  test(`editor layout ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await stub(page);
    await page.goto('/cms/material/news/news-numune');
    await expect(page.getByRole('button', { name: 'Redaktəyə götür →' })).toBeVisible();
    await expect(page.locator('iframe')).toHaveCount(0); // on demand here
    // The checklist leads to the field.
    await page.getByRole('region', { name: 'Dərc üçün siyahı' }).getByRole('button', { name: 'Tarix' }).click();
    await expect(page.getByLabel('Tarix', { exact: true })).toBeFocused();
    await page.evaluate(() => { window.scrollTo(0, 0); });
    await shot(page, `c3-v2redaktor-${String(width)}`);
    await page.getByRole('button', { name: 'Önizləmə' }).click();
    await expect(page.frameLocator('iframe').getByRole('heading', { level: 1, includeHidden: true })).toHaveText('Nümunə xəbər');
    await axe(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}

for (const width of [1440, 390]) {
  test(`comments and planned publishing ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await stub(page);
    await page.route('**/api/v1/cms/items/news/news-numune', (route) => route.fulfill({ json: { ...newsDoc, workflow: 'approved', nextStates: ['published', 'draft'] } }));
    const sent: unknown[] = [];
    await page.route('**/news-numune/{comments,plan}', (route) => {
      sent.push(route.request().postDataJSON());
      return route.fulfill({ status: 204 });
    });
    await page.goto('/cms/material/news/news-numune');
    await expect(page.getByText('Ramil H. də buradadır')).toBeVisible();

    // About the selected words, to a colleague by name.
    const team = page.getByRole('region', { name: 'Şərhlər' });
    await expect(team.getByText('Köhnə şərh')).toHaveCount(0);
    await page.getByRole('textbox', { name: 'Başlıq' }).focus();
    await page.keyboard.press('Control+a');
    await expect(team.locator('.about')).toContainText('Başlıq');
    await expect(team.locator('.about i')).toHaveText('«Nümunə xəbər»');
    const write = team.getByRole('textbox', { name: 'Yeni şərh' });
    await write.pressSequentially('Dəyişək? @ra');
    await team.getByRole('button', { name: '@ramil.h' }).click();
    await expect(write).toHaveValue('Dəyişək? @ramil.h ');
    await team.getByRole('button', { name: 'Göndər' }).click();
    await expect(write).toHaveValue('');
    expect(sent.at(-1)).toEqual({ body: 'Dəyişək? @ramil.h ', field: 'title', quote: 'Nümunə xəbər' });
    // From the comment to its place.
    await team.getByRole('button', { name: /^Mətn/ }).click();
    await expect(page.getByRole('textbox', { name: 'Mətn', exact: true })).toBeFocused();

    const plan = page.getByRole('region', { name: 'Dərc vaxtı' });
    await plan.getByLabel('Dərc vaxtı').fill('2027-01-05T09:30');
    await plan.getByRole('button', { name: 'Vaxta görə dərc et' }).click();
    await expect.poll(() => sent.at(-1)).toEqual({ at: new Date('2027-01-05T09:30').toISOString() });
    await axe(page);
    await plan.scrollIntoViewIfNeeded();
    await shot(page, `c3-derc-vaxti-${String(width)}`);
    await team.scrollIntoViewIfNeeded();
    await shot(page, `c3-serhler-${String(width)}`);
  });
}

test('the board shows who called me, and leads there', async ({ page }) => {
  await stub(page);
  await page.goto('/cms/panel');
  await page.getByRole('region', { name: 'Sizi çağırıblar' }).getByRole('link', { name: /mənbə hanı/ }).click();
  await expect(page).toHaveURL(/material\/news\/news-numune$/);
});

for (const [kind, name] of [['hava', 'hava'], ['poem', 'seir']] as const) {
  for (const width of [1440, 390]) {
    test(`editor of a ${kind} without ids ${String(width)}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await stub(page);
      await page.goto(`/cms/material/${kind}/${kind}-1`);
      const form = page.locator('form.cms-editor');
      await expect(form.getByRole('link', { name: 'Nümunə mənbə' })).toBeVisible();
      if (kind === 'hava') {
        const by = form.getByRole('group', { name: 'İfaçılar' });
        await expect(by.getByRole('link')).toHaveText(['Aşıq Nümunə', 'Aşıq İkinci']);
        await expect(by).toContainText('Nümunə kitab');
        await expect(by).toContainText('mənbəsiz');
      } else {
        await expect(form.getByLabel('Şeirin mətni')).toHaveValue('Birinci misra\nİkinci misra');
        await form.getByRole('group', { name: 'Müəllif' }).getByRole('button').click();
      }
      await expect(form.getByText('JSON')).toHaveCount(0);
      await axe(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      await expect(page.locator('.cms-rich-text, .verse').first()).toBeVisible();
      await form.locator(kind === 'hava' ? '.cms-rels' : '.cms-poem').evaluate((x) => { x.scrollIntoView(); window.scrollBy({ top: -160, behavior: 'instant' }); });
      await shot(page, `c4-${name}-${String(width)}`);
    });
  }
}

const near = (n: number) => expect.closeTo(n, 0) as unknown as number;

test('the picture of an item: choose, crop, focal point, seen beside the editor', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await stub(page);
  // 4 × 3 px, drawn as large as the frame allows.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAEElEQVR4nGOIymuEIwbiOAB2aBJhnlLJjQAAAABJRU5ErkJggg==', 'base64');
  await page.route('**/cms/media/*/thumb*', (route) => route.fulfill({ contentType: 'image/png', body: png }));
  let sent: { fields?: Record<string, unknown> } = {};
  await page.route('**/api/v1/cms/items/news/news-numune', (route) => {
    const doc = { ...newsDoc, fields: { ...newsDoc.fields, image: null } };
    if (route.request().method() !== 'PUT') return route.fulfill({ json: doc });
    sent = route.request().postDataJSON() as typeof sent;
    return route.fulfill({ json: { ...doc, ...sent, rev: 2 } });
  });
  await page.goto('/cms/material/news/news-numune');
  const field = page.getByRole('group', { name: 'Şəkil' });
  await field.getByRole('button', { name: 'Kitabxanadan seç' }).click();
  await field.getByRole('option', { name: /Nümunə foto/ }).click();
  await expect(field.getByLabel('Şəklin təsviri (görməyənlər üçün)')).toHaveValue('Nümunə foto');
  await field.locator('.cms-frame-box img').evaluate((x: HTMLImageElement) => { x.style.width = '400px'; });
  const box = await field.locator('.cms-frame-box').boundingBox();
  if (!box) throw new Error('no frame');
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.7, { steps: 5 });
  await page.mouse.up();
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.4);
  await page.getByRole('button', { name: 'Yadda saxla', exact: true }).click();
  await expect.poll(() => sent.fields?.image).toMatchObject({ mediaId: 'media-1', alt: 'Nümunə foto', crop: { x: near(25), y: near(20), w: near(50), h: near(50) }, focus: { x: near(50), y: near(40) } });
  // By keyboard too.
  await field.getByText('Dəqiq ölçülər (%)').click();
  await field.getByLabel('Kəsim: en').fill('30');
  await expect(page.frameLocator('iframe').locator('.page-picture img')).toHaveAttribute('alt', 'Nümunə foto');
  await axe(page);
  await shot(page, 'c4-sekil-1440');
});

for (const width of [1440, 390]) {
  test(`translations ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await stub(page);
    await page.goto('/cms/tercume');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tərcümələr');
    await expect(page.getByRole('main')).toContainText('English 62%');
    await axe(page);
    await shot(page, `c4-tercumeler-${String(width)}`);
    await page.getByRole('row', { name: /Nümunə xəbər/ }).getByRole('link', { name: /^Hazır/ }).click();
    const title = page.getByRole('textbox', { name: 'Başlıq (EN)' });
    await expect(title).toHaveValue('Sample news');
    await expect(page.getByText('Azərbaycan mətni tərcümədən sonra dəyişib')).toBeVisible();
    let sent: unknown;
    await page.route('**/translations/en', (route) => { sent = route.request().postDataJSON(); return route.fulfill({ json: {} }); });
    await title.fill('The sample');
    // Leaving asks first.
    page.once('dialog', (d) => void d.dismiss());
    await page.getByRole('button', { name: 'RU', exact: true }).click();
    await expect(title).toHaveValue('The sample');
    if (width === 1440) await expect(page.frameLocator('iframe').getByRole('heading', { level: 1, includeHidden: true })).toHaveText('The sample');
    await axe(page);
    await shot(page, `c4-tercume-${String(width)}`);
    await page.getByRole('button', { name: 'Hazırdır, saytda göstər' }).click();
    await expect.poll(() => sent).toMatchObject({ status: 'ready', base: '2026-12-23T10:00:00Z', fields: { title: 'The sample' } });
  });
}
