import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { KINDS, NEW_FIELDS, READONLY_FIELDS, type Kind } from '../src/features/cms/model';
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

async function signIn(page: Page) {
  const out = execFileSync(process.env.E2E_API_BIN ?? 'api', ['dev', 'totp', '--email', EMAIL], { encoding: 'utf8' });
  await page.goto('/cms/login');
  await page.locator('input[name=email]').fill(EMAIL);
  await page.locator('input[name=password]').fill(process.env.DEV_DEMO_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Davam et' }).click();
  // Typed digit by digit: the boxes move on by themselves.
  await expect(page.getByLabel('Rəqəm 1')).toBeFocused();
  await page.keyboard.type(out.trim().slice(0, 6));
  await page.getByRole('button', { name: 'Daxil ol' }).click();
  await expect(page).not.toHaveURL(/login/);
}

test.describe.configure({ mode: 'serial' });
let page: Page;
test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  await signIn(page);
});
test.afterAll(() => page.close());

for (const kind of KINDS) {
  test(`${kind}: create, save, reload`, async () => {
    const sel = SELECT[kind];
    const slug = `${RUN}-${kind}`;
    const form = page.locator('.cms-editor form').first();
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
    const relations = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith('/relations'));
    const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith(`/cms/items/${kind}/${doc.id}`));
    await page.getByRole('button', { name: 'Yadda saxla' }).click();
    const put = await saved;
    expect(put.status(), await put.text()).toBe(200);
    expect((await relations).status()).toBe(200);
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
