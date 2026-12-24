import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { KINDS, NEW_FIELDS, READONLY_FIELDS, type Kind } from '../src/features/cms/model';
import { signIn } from './signIn';
import { publicPath } from '../src/features/cms/seoPaths';

// Every kind is created and saved through the editor against the real
// server. The unit tests mock the API, so nobody saw that the server
// refused every save with 422 (EM 23.12, P0).
const RUN = process.env.E2E_RUN ?? 'e2e';
const EMAIL = process.env.E2E_EMAIL ?? 'demo-admin@goyce.local';
const SELECT: Partial<Record<Kind, { label: string; value: string }>> = {
  ashiq: { label: 'Rol', value: 'ifaci' },
  media: { label: 'Növ', value: 'video' },
  place: { label: 'Səviyyə', value: 'kend' },
  page: { label: 'Bölmə', value: 'haqqinda' },
};
const titleField = (k: Kind) => ['displayName', 'title', 'name', 'term'].find((f) => f in NEW_FIELDS[k]) ?? 'title';
const LABEL: Record<string, string> = { displayName: 'Görünən ad', title: 'Başlıq', name: 'Ad', term: 'Termin' };

interface Doc {
  id: string;
  fields: Record<string, unknown>;
}

// The live preview draws the site's own page from the server's answer: each
// kind once, seeded and full of relations.
const NO_PAGE = ['source', 'glossary', 'notation'];

async function pick(group: Locator, name: string) {
  await group.getByRole('button', { name: /əlavə et|dəyiş/ }).first().click();
  await group.getByRole('combobox').fill(name);
  await group.getByRole('option', { name: new RegExp(name) }).first().click();
  await expect(group.getByRole('link', { name: new RegExp(name) })).toBeVisible();
}

test.describe.configure({ mode: 'serial' });
let page: Page;
test.beforeAll(async ({ browser }) => {
  page = await (await browser.newContext()).newPage();
  await signIn(page, EMAIL);
});
test.afterAll(() => page.context().close());

for (const kind of KINDS) {
  test(`${kind}: create, save, reload`, async () => {
    const sel = SELECT[kind];
    const slug = `${RUN}-${kind}`;
    const form = page.locator('form.cms-editor');
    const field = (label: string) => form.getByLabel(label, { exact: true });
    const title = field(LABEL[titleField(kind)] ?? '');

    // A wrapping label's text includes the options, so not by exact label.
    const select = form.locator('label', { hasText: new RegExp(`^${sel?.label ?? ''}`) }).locator('select[required]');

    await page.goto(`/cms/yeni/${kind}`);
    await field('Ünvan adı (slug)').fill(slug);
    await title.fill(`Sınaq ${kind}`);
    if (sel) await select.selectOption(sel.value);
    const created = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith(`/cms/items/${kind}`));
    await page.getByRole('button', { name: 'Qaralama yarat' }).click();
    const res = await created;
    expect(res.status(), await res.text()).toBe(201);
    const doc = (await res.json()) as Doc;
    // The empty form has every field of the domain type (a source has no
    // slug of its own: the form's slug only becomes its id).
    const own = Object.keys(NEW_FIELDS[kind]).filter((k) => kind !== 'source' || k !== 'slug');
    expect(Object.keys(doc.fields).filter((k) => !READONLY_FIELDS.has(k)).sort()).toEqual(own.sort());
    await expect(page).toHaveURL(new RegExp(`/cms/material/${kind}/${doc.id}$`));

    // One save for the fields and the SEO panel.
    await title.fill(`Sınaq ${kind} 2`);
    const seo = publicPath(kind, slug) !== null;
    const seoTitle = page.getByLabel(/^Səhifə başlığı/);
    const seoText = page.getByLabel(/^Təsvir \(meta description\)/);
    const seoImage = page.getByLabel(/^Paylaşım şəkli/);
    const noindex = page.getByLabel(/noindex/);
    if (seo) {
      await seoTitle.fill(`SEO ${kind}`);
      await seoText.fill('Axtarış üçün təsvir');
      await seoImage.fill('/assets/og.jpg');
      await noindex.check();
    } else {
      await expect(seoTitle).toHaveCount(0);
    }
    const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith(`/cms/items/${kind}/${doc.id}`));
    await page.getByRole('button', { name: 'Yadda saxla' }).click();
    const put = await saved;
    expect(put.status(), await put.text()).toBe(200);
    await expect(page.locator('.cms-editor [role=alert]')).toHaveCount(0);

    await page.reload();
    await expect(title).toHaveValue(`Sınaq ${kind} 2`);
    if (sel) await expect(select).toHaveValue(sel.value);
    if (seo) {
      await expect(seoTitle).toHaveValue(`SEO ${kind}`);
      await expect(seoText).toHaveValue('Axtarış üçün təsvir');
      await expect(seoImage).toHaveValue('/assets/og.jpg');
      await expect(noindex).toBeChecked();
    }
  });
}

// C1 part 3 against the real server: palette, «Geri al», errors in words.
test('Ctrl K finds the material without Azerbaijani letters', async () => {
  await page.goto('/cms/panel');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox').fill('SINAQ poem 2');
  await expect(dialog.getByRole('option').first()).toContainText('Sınaq poem 2');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/cms\/material\/poem\//);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sınaq poem 2');
});

test('a stage and a deletion are taken back with «Geri al»', async () => {
  const toast = page.locator('.cms-toast').last().getByRole('paragraph');
  const undo = page.getByRole('button', { name: 'Geri al' }).last();
  const move = page.getByRole('button', { name: 'Redaktəyə götür →' });
  await move.click();
  await expect(toast).toHaveText('«Sınaq poem 2» Redaktədə mərhələsinə keçdi');
  await expect(move).toHaveCount(0);
  await undo.click();
  await expect(toast).toHaveText('«Sınaq poem 2» Qaralama mərhələsinə keçdi');
  await expect(move).toBeVisible();

  const address = page.url();
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Daha çox' }).click();
  await page.getByRole('menuitem', { name: 'Zibil qutusuna at' }).click();
  await expect(toast).toHaveText('«Sınaq poem 2» zibil qutusuna atıldı');
  await expect(page).toHaveURL(/\/cms\/material$/);
  await undo.click();
  await expect(toast).toHaveText('Bərpa olundu: Sınaq poem 2');
  await page.goto(address);
  await expect(move).toBeVisible();
});

test('a taken slug is refused in Azerbaijani', async () => {
  await page.goto('/cms/yeni/news');
  await page.getByLabel('Ünvan adı (slug)', { exact: true }).fill(`${RUN}-news`);
  await page.getByLabel('Başlıq', { exact: true }).fill('Təkrar');
  await page.getByRole('button', { name: 'Qaralama yarat' }).click();
  await expect(page.locator('.cms-editor [role=alert]')).toHaveText('Bu id və ya ünvan adı (slug) artıq istifadə olunur.');
});

test('a date nobody knows is marked «naməlum» and a real one takes the mark away', async () => {
  await page.goto(`/cms/material/news/news-${RUN}-news`);
  const mark = page.getByRole('checkbox', { name: 'Tarix: Naməlum' });
  const save = async () => {
    await page.getByRole('button', { name: 'Yadda saxla' }).click();
    await expect(page.locator('.cms-save')).toHaveText('✓ Yadda saxlanıldı');
    await page.reload();
  };
  await mark.check();
  await save();
  await expect(mark).toBeChecked();
  await page.getByLabel('Tarix', { exact: true }).fill('2026-12-23');
  await expect(mark).not.toBeChecked();
  await save();
  await expect(mark).not.toBeChecked();
  await expect(page.getByLabel('Tarix', { exact: true })).toHaveValue('2026-12-23');
});

// C3: autosave and two editors, against the real server.
test('autosave: typed text is there after a reload, without a button', async () => {
  await page.goto(`/cms/material/news/news-${RUN}-news`);
  const lead = page.getByRole('textbox', { name: 'Giriş mətni', exact: true });
  await lead.fill('Avtomatik');
  await expect(page.locator('.cms-save')).toHaveText('✓ Yadda saxlanıldı');
  await page.reload();
  await expect(lead).toHaveValue('Avtomatik');
  // Leaving at once saves too, and the request outlives the page.
  await lead.fill('Tələsik');
  const saved = page.waitForRequest((r) => r.method() === 'PUT');
  await page.getByRole('link', { name: 'Materiallar' }).first().click();
  expect((await saved).postDataJSON()).toMatchObject({ auto: true, fields: { lead: 'Tələsik' } });
  await expect(page).toHaveURL(/\/cms\/material$/);
  await page.reload();
  await expect(async () => {
    await page.goto(`/cms/material/news/news-${RUN}-news`);
    await expect(lead).toHaveValue('Tələsik', { timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
});

test('formatted text: saved, checked by the server, there after a reload', async () => {
  await page.goto(`/cms/material/news/news-${RUN}-news`);
  const text = page.getByRole('textbox', { name: 'Mətn', exact: true });
  await text.click();
  await page.keyboard.type('Adi ');
  await page.keyboard.press('Control+b');
  await page.keyboard.type('qalın');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/şeir');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Birinci misra');
  await page.keyboard.press('Enter');
  await page.keyboard.type('İkinci misra');
  await expect(page.locator('.cms-save')).toHaveText('✓ Yadda saxlanıldı');
  await page.reload();
  await expect(text.locator('strong')).toHaveText('qalın');
  await expect(text.locator('.rich-stanza br')).toHaveCount(1);
  // The server gives the plain text to search.
  await page.goto('/cms/material?q=ikinci+misra');
  await expect(page.locator('.cms-list tbody a').first()).toHaveText('Sınaq news 2');
});

test('two windows: another field is merged, the same field asks', async () => {
  const other = await page.context().newPage();
  const address = `/cms/material/news/news-${RUN}-news`;
  const save = async (p: Page) => { await p.keyboard.press('Control+s'); };
  const title = (p: Page) => p.getByLabel('Başlıq', { exact: true });
  const lead = (p: Page) => p.getByRole('textbox', { name: 'Giriş mətni', exact: true });
  await page.goto(address);
  await other.goto(address);
  await lead(other).fill('Digər pəncərədən');
  await save(other);
  await expect(other.locator('.cms-save')).toHaveText('✓ Yadda saxlanıldı');
  await title(page).fill('Birinci');
  await save(page);
  await expect(page.locator('.cms-save')).toHaveText('✓ Yadda saxlanıldı');
  await expect(lead(page)).toHaveValue('Digər pəncərədən');
  await expect(page.locator('.cms-clash')).toHaveCount(0);

  await title(other).fill('İkinci');
  await save(other);
  const clash = other.locator('.cms-clash');
  await expect(clash).toContainText('Siz də eyni sahələri dəyişmisiniz: Başlıq.');
  await clash.getByRole('button', { name: 'Müqayisə et' }).click();
  await expect(clash.locator('dd').first()).toContainText('Birinci');
  await expect(clash.locator('dd').last()).toContainText('İkinci');
  await page.reload();
  await expect(title(page)).toHaveValue('Birinci'); // nothing overwritten yet
  await clash.getByRole('button', { name: 'Üstünə yaz' }).click();
  await expect(clash).toHaveCount(0);
  await expect(other.locator('.cms-save')).toHaveText('✓ Yadda saxlanıldı');
  await page.reload();
  await expect(title(page)).toHaveValue('İkinci');
  await other.close();
  await title(page).fill('Sınaq news 2'); // the tests below look for it
  await save(page);
  await expect(page.locator('.cms-save')).toHaveText('✓ Yadda saxlanıldı');
});

// C2: the list against the real server.
test('the list counts, filters and searches', async () => {
  await page.goto('/cms/material');
  const tab = page.getByRole('button', { name: /^Şeirlər \d/ });
  await tab.click();
  await expect(page.locator('.cms-list tbody a').filter({ hasText: 'Sınaq poem 2' }).first()).toBeVisible();
  await expect(page.locator('.cms-page-head p')).toHaveText(`${(await tab.innerText()).replace(/^Şeirlər /, '')} material`);
  await page.getByRole('searchbox').fill('sinaq POEM');
  await expect(page.locator('.cms-list tbody a').first()).toHaveText('Sınaq poem 2');
  await page.getByRole('button', { name: 'Mənbə', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Mənbəsi var' }).click();
  await expect(page.locator('.cms-nothing')).toBeVisible();
});

test('several at once: stage, assignee, tag, trash, and «Geri al»', async () => {
  const toast = page.locator('.cms-toast').last().getByRole('paragraph');
  const undo = page.getByRole('button', { name: 'Geri al' }).last();
  await page.goto('/cms/material?q=sinaq');
  const names = ['Sınaq news 2', 'Sınaq page 2'];
  const choose = async () => {
    for (const n of names) await page.getByRole('checkbox', { name: `Seç: ${n}`, exact: true }).first().check();
  };
  const cell = (n: string, i: number) => page.locator('.cms-list tbody tr').filter({ hasText: n }).first().locator('td').nth(i);
  const bar = page.getByRole('toolbar');

  await choose();
  await bar.getByRole('button', { name: 'Status' }).click();
  await page.getByRole('menuitem', { name: 'Redaktədə' }).click();
  await expect(toast).toHaveText('2 material Redaktədə mərhələsinə keçdi');
  for (const n of names) await expect(cell(n, 3)).toHaveText('Redaktədə');
  await undo.click();
  await expect(toast).toHaveText('Dəyişiklik geri alındı');
  for (const n of names) await expect(cell(n, 3)).toHaveText('Qaralama');

  await choose();
  await bar.getByRole('button', { name: 'Məsul' }).click();
  await page.getByRole('menuitem', { name: 'Mənə ver' }).click();
  for (const n of names) await expect(cell(n, 5)).toHaveText('Siz');

  await choose();
  await bar.getByRole('button', { name: 'Etiket' }).click();
  await page.getByRole('textbox', { name: /Yeni etiket/ }).fill('yoxlama');
  await page.keyboard.press('Enter');
  for (const n of names) await expect(cell(n, 1)).toContainText('#yoxlama');

  // Not ready to publish: the reason, not a silent skip.
  await choose();
  await bar.getByRole('button', { name: 'Status' }).click();
  await page.getByRole('menuitem', { name: 'Dərc olunub' }).click();
  await expect(page.locator('.cms-failed li')).toHaveCount(2);
  await expect(page.locator('.cms-failed li').first()).toContainText('mərhələsinə keçmək olmaz');

  await bar.getByRole('button', { name: 'Zibil qutusuna at' }).click();
  await expect(toast).toHaveText('2 material zibil qutusuna atıldı');
  await undo.click();
  await expect(toast).toHaveText('Dəyişiklik geri alındı');
  for (const n of names) {
    await expect(cell(n, 5)).toHaveText('Siz');
    await expect(cell(n, 1)).toContainText('#yoxlama');
  }
});

test('a saved view opens the same filter', async () => {
  await page.goto('/cms/material?kind=poem&assignee=me');
  const views = page.getByRole('button', { name: /Görünüşlər/ });
  await views.click();
  await page.getByRole('textbox', { name: /Bu görünüşü saxla/ }).fill(`Şeirlərim ${RUN}`);
  await page.keyboard.press('Enter');
  await expect(page.locator('.cms-toast').last()).toContainText('görünüşü saxlanıldı');
  await page.goto('/cms/material');
  await views.click();
  await page.getByRole('menuitemradio', { name: `Şeirlərim ${RUN}` }).click();
  await expect(page).toHaveURL(/\?kind=poem&assignee=me$/);
});

test('CSV: export, change a cell, import', async () => {
  await page.goto('/cms/material?kind=glossary&q=sinaq');
  await page.getByRole('button', { name: /İxrac/ }).click();
  const saved = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'İdxal üçün CSV (bütün sahələr)' }).click();
  const text = readFileSync(await (await saved).path(), 'utf8');
  expect(text).toContain('Sınaq glossary 2');
  const id = /glossary;([^;]+);/.exec(text)?.[1] ?? '';
  const file = `kind;id;slug;term;definition\r\nglossary;${id};;;CSV-dən gələn tərif\r\nglossary;;${RUN}-csv;Sınaq CSV;Yeni tərif\r\nglossary;;Pis Slug;X;\r\n`;
  await page.getByRole('button', { name: /İxrac/ }).click();
  await page.getByRole('menuitem', { name: 'CSV-dən idxal et…' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input[type=file]').setInputFiles({ name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from(file) });
  await expect(dialog.getByRole('row').nth(1)).toContainText('Dəyişəcək Tərif');
  await dialog.getByRole('button', { name: 'Tətbiq et (2)' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Hazırdır: 2 material yazıldı, 1 sətirdə xəta.');
  await dialog.getByRole('button', { name: 'Bağla' }).click();
  await expect(page.locator('.cms-list tbody a').filter({ hasText: 'Sınaq CSV' }).first()).toBeVisible();
  await page.goto(`/cms/material/glossary/${id}`);
  await expect(page.locator('.cms-editor label', { hasText: 'Tərif' }).locator('textarea')).toHaveValue('CSV-dən gələn tərif');
});

for (const kind of KINDS.filter((k) => !NO_PAGE.includes(k))) {
  test(`${kind}: live preview`, async () => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const list = await page.request.get(`/api/v1/cms/items?kind=${kind}&pageSize=50`);
    const { items } = (await list.json()) as { items: { id: string }[] };
    expect(items.length).toBeGreaterThan(0);
    const errors: string[] = [];
    const onError = (e: Error) => { errors.push(e.message); };
    page.on('pageerror', onError);
    for (const { id } of [items[0], items.at(-1)].filter((x) => x !== undefined)) {
      await page.goto(`/cms/material/${kind}/${id}`);
      const name = await page.locator('form.cms-editor .cms-name textarea').inputValue();
      // A text page is a part of its section: its title is the second level.
      await expect(page.frameLocator('iframe').locator(kind === 'page' ? '.text-page h2' : 'h1').first()).toContainText(name.trim());
      await expect(page.locator('.cms-preview [role=status]')).toHaveCount(0);
    }
    page.off('pageerror', onError);
    expect(errors).toEqual([]);
  });
}

test('comments, the hour of publishing and the words that changed', async () => {
  await page.goto('/cms/yeni/news');
  const form = page.locator('form.cms-editor');
  await form.getByLabel('Ünvan adı (slug)').fill(`${RUN}-komanda`);
  await form.getByLabel('Başlıq', { exact: true }).fill('Komanda sınağı');
  await page.getByRole('button', { name: 'Qaralama yarat' }).click();
  await expect(page).toHaveURL(/material\/news\//);

  const team = page.getByRole('region', { name: 'Şərhlər' });
  await team.getByRole('textbox', { name: 'Yeni şərh' }).fill('Mənbə lazımdır');
  await team.getByRole('button', { name: 'Göndər' }).click();
  await expect(team.locator('.body')).toHaveText('Mənbə lazımdır');
  await team.getByRole('button', { name: 'Cavab yaz' }).click();
  await team.getByRole('textbox', { name: 'Cavab yaz' }).fill('Əlavə olundu');
  await team.getByRole('button', { name: 'Göndər' }).first().click();
  await expect(team.locator('.body')).toHaveText(['Mənbə lazımdır', 'Əlavə olundu']);
  await team.getByRole('button', { name: 'Həll olundu' }).click();
  await expect(team.getByRole('button', { name: 'Bağlanmış şərhlər (1)' })).toBeVisible();

  await form.getByLabel('Başlıq', { exact: true }).fill('Komanda böyük sınağı');
  await page.getByRole('button', { name: 'Yadda saxla', exact: true }).click();
  await expect(page.locator('.cms-save')).toContainText('Yadda saxlanıldı');
  await page.getByRole('button', { name: /^№1 / }).click();
  await expect(page.locator('.cms-version ins')).toHaveText('böyük ');

  // Complete, then through the stages to «approved».
  await form.getByLabel('Tarix: Naməlum').check();
  await page.getByRole('textbox', { name: 'Mətn', exact: true }).click();
  await page.keyboard.type('Xəbərin mətni');
  await form.getByLabel('Kateqoriya').selectOption('elmi-tedbirler');
  await pick(form.getByRole('group', { name: 'Mənbələr' }), 'Sınaq source');
  await form.locator('[data-field=rights] select').selectOption('open');
  for (const step of ['Redaktəyə götür →', 'Yoxlamaya göndər →', 'Təsdiqlə →']) await page.getByRole('button', { name: step }).click();
  const plan = page.getByRole('region', { name: 'Dərc vaxtı' });
  await plan.getByRole('button', { name: 'Vaxta görə dərc et' }).click();
  await expect(plan).toContainText('avtomatik dərc olunacaq');
  await page.reload();
  await expect(plan).toContainText('avtomatik dərc olunacaq');
  await plan.getByRole('button', { name: 'Vaxtı ləğv et' }).click();
  await expect(plan.getByLabel('Dərc vaxtı')).toBeVisible();
});

// Everything by name: the author on the poem's page, the performer on the
// tune's (only with a source), lists as chips.
test('relations and lists without ids', async () => {
  const open = async (kind: string) => {
    await page.goto(`/cms/material/${kind}/${kind}-${RUN}-${kind}`);
    await expect(page.locator('.cms-save')).toContainText('Yadda saxlanıldı');
    return page.locator('form.cms-editor');
  };
  const saved = async () => {
    await page.keyboard.press('Control+s');
    await expect(page.locator('.cms-save')).toContainText('Yadda saxlanıldı');
  };
  let form = await open('poem');
  await expect(page.getByRole('button', { name: 'Müəllif (aşıq)' })).toBeVisible();
  await pick(form.getByRole('group', { name: 'Müəllif' }), 'Sınaq ashiq');
  await form.getByLabel('Janr').selectOption('gerayli');
  await form.getByLabel('Şeirin mətni').fill('Birinci misra\nİkinci misra\n\nYeni bənd');
  await saved();
  await expect(page.getByRole('button', { name: 'Müəllif (aşıq)' })).toHaveCount(0);

  form = await open('hava');
  const performers = form.getByRole('group', { name: 'İfaçılar' });
  await performers.getByRole('button', { name: '+ əlavə et' }).click();
  await performers.getByRole('combobox').fill('Sınaq ashiq');
  await performers.getByRole('option', { name: /Sınaq ashiq/ }).first().click();
  await expect(performers).toContainText('yalnız mənbə ilə bağlanır');
  await performers.getByRole('combobox').fill('Sınaq source');
  await performers.getByRole('option', { name: /Sınaq source/ }).first().click();
  await expect(performers.getByRole('link', { name: /Sınaq ashiq/ })).toBeVisible();
  await saved();

  form = await open('publication');
  const authors = form.getByRole('group', { name: 'Müəlliflər' });
  await authors.getByRole('textbox').fill('Abbasov İ.');
  await authors.getByRole('textbox').press('Enter');
  await form.getByLabel('Jurnal').fill('Azərbaycan şifahi xalq ədəbiyyatı');
  await saved();
  await page.reload();
  await expect(authors.getByText('Abbasov İ.')).toBeVisible();
  await expect(form.getByLabel('Jurnal')).toHaveValue('Azərbaycan şifahi xalq ədəbiyyatı');

  // The other side sees both, by name.
  form = await open('ashiq');
  await expect(form.getByRole('group', { name: 'Şeirləri' }).getByRole('link', { name: /Sınaq poem/ })).toBeVisible();
  await expect(form.getByRole('group', { name: 'İfa etdiyi havalar' })).toContainText('Sınaq source');
});

test('a translation goes to the site only when it is ready', async () => {
  const slug = `${RUN}-news`;
  await page.goto(`/cms/material/news/news-${slug}?dil=en`);
  const title = page.getByRole('textbox', { name: 'Başlıq (EN)' });
  await title.fill('Test news');
  await page.getByRole('textbox', { name: 'Mətn (EN)', exact: true }).click();
  await page.keyboard.type('Text in English');
  await page.getByRole('button', { name: 'Qaralama kimi saxla' }).click();
  await expect(page.getByText('Tərcümə yoxlanılır').first()).toBeVisible();
  const site = async () => ((await (await page.request.get(`/api/v1/news/${slug}?lang=en`)).json()) as { title: string }).title;
  // Development shows drafts of items, never a draft of a translation.
  expect(await site()).toContain('Sınaq news');
  await page.getByRole('button', { name: 'Hazırdır, saytda göstər' }).click();
  await expect(page.locator('.cms-tr-state')).toContainText('Hazır');
  await expect.poll(site).toBe('Test news');
  await page.goto('/cms/tercume');
  await page.locator('.cms-tr-filter').getByLabel('Növ').selectOption('news');
  await expect(page.getByRole('row', { name: /Sınaq news 2/ }).first()).toContainText('Hazır');
});

test('the media library: a folder, a file in it, where it is used', async () => {
  const title = 'Sınaq media 2';
  await page.goto('/cms/media');
  await page.getByRole('button', { name: '+ Yeni qovluq' }).click();
  await page.getByRole('textbox', { name: 'Qovluğun adı' }).fill(`Qovluq ${RUN}`);
  await page.getByRole('button', { name: 'Yadda saxla' }).click();
  const folder = page.getByRole('button', { name: new RegExp(`^Qovluq ${RUN}`) });
  await expect(folder).toContainText('0');
  await page.getByRole('searchbox').fill(title);
  await page.getByRole('checkbox', { name: `Seç: ${title}` }).first().check();
  await page.getByLabel('Qovluğa köçür').selectOption(`Qovluq ${RUN}`);
  await expect(folder).toContainText('1');
  await folder.click();
  await page.locator('.cms-tiles .face').first().click();
  const file = page.getByRole('complementary', { name: 'Seçilmiş fayl' });
  await file.getByLabel('Müəllif').fill('Sınaq müəllifi');
  await file.getByRole('button', { name: 'Yadda saxla' }).click();
  await expect(page.getByText('Yadda saxlanıldı.')).toBeVisible();
  await expect(file).toContainText(/istifadə olun/i);
});
