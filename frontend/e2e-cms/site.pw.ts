import { expect, test, type Page } from '@playwright/test';
import { signIn } from './signIn';

// The site builder against the real server: what is published is on the site
// for a visitor, a draft is not, and one step brings the former state back.
test.describe.configure({ mode: 'serial' });
let page: Page;
let visitor: Page;

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  await signIn(page, 'demo-admin@goyce.local'); // the builder is for super_admin
  visitor = await (await browser.newContext()).newPage();
});
test.afterAll(async () => {
  await page.close();
  await visitor.context().close();
});

const status = () => page.locator('.cms-site-head [role=status]');
const block = (name: string) => page.locator('.cms-block-name').filter({ has: page.locator('b', { hasText: new RegExp(`^${name}$`) }) });
const publish = async () => {
  await page.getByRole('button', { name: 'Dərc et' }).click();
  await expect(status()).toHaveText('Saytda olduğu kimidir');
};
const choose = async (what: RegExp) => {
  await page.getByRole('button', { name: 'Versiyalar' }).click();
  await page.getByRole('menuitem', { name: what }).click();
  await page.getByRole('button', { name: 'Bəli' }).click();
};
const run = process.env.E2E_RUN ?? '';

test('a page of the owner: made, filled, published, changed, brought back, deleted', async () => {
  const at = `/sehife/fond-${run}`;
  await page.goto('/cms/sehifeler');
  await page.getByRole('button', { name: '+ Yeni səhifə' }).click();
  await page.getByLabel('Başlıq', { exact: true }).fill(`Fond ${run}`);
  await page.getByRole('radio', { name: /Məqalə/ }).check();
  await page.getByRole('button', { name: 'Yarat' }).click();
  await expect(page).toHaveURL(new RegExp(`/cms/sehifeler/s/fond-${run}$`));
  expect((await visitor.goto(at))?.status()).toBe(404); // only a draft

  await block('Sitat').click();
  await page.getByLabel('Mətn *').fill('Sazın sözü qalır');
  await block('Mətn').click();
  await page.getByRole('textbox', { name: 'Mətn *' }).fill('Fondun tarixi');
  // The call has no button yet: hidden, it does not stand in the way.
  await page.getByRole('listitem').filter({ hasText: 'Çağırış' }).getByRole('checkbox', { name: 'Görünür' }).uncheck();
  await publish();
  expect((await visitor.goto(at))?.status()).toBe(200);
  await expect(visitor).toHaveTitle(new RegExp(`Fond ${run}`));
  await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(`Fond ${run}`);
  await expect(visitor.getByText('«Sazın sözü qalır»')).toBeVisible();
  await expect(visitor.getByText('Fondun tarixi')).toBeVisible();

  await block('Sitat').click();
  await page.getByLabel('Mətn *').fill('Başqa söz');
  await expect(status()).toHaveText('1 dərc olunmamış dəyişiklik');
  await visitor.reload();
  await expect(visitor.getByText('«Sazın sözü qalır»')).toBeVisible();
  await publish();
  await visitor.reload();
  await expect(visitor.getByText('«Başqa söz»')).toBeVisible();
  await choose(/Əvvəlki versiya/);
  await expect(page.getByText('Versiya qaytarıldı')).toBeVisible();
  await visitor.reload();
  await expect(visitor.getByText('«Sazın sözü qalır»')).toBeVisible();

  await page.getByRole('button', { name: 'Səhifəni sil' }).click();
  await page.getByRole('button', { name: 'Bəli' }).click();
  await expect(page).toHaveURL(/\/cms\/sehifeler$/);
  expect((await visitor.goto(at))?.status()).toBe(404);
});

test('the home page: a block moved and hidden, then the built-in look', async () => {
  await page.goto('/cms/ana-sehife');
  await page.getByRole('listitem').filter({ hasText: 'Material təqdim et' }).getByRole('checkbox', { name: 'Görünür' }).uncheck();
  await page.getByRole('button', { name: '+ Blok əlavə et' }).click();
  await page.getByRole('menuitem', { name: 'Elan zolağı' }).click();
  await page.getByLabel('Mətn *').fill('Festival sabahdır');
  await publish();
  await visitor.goto('/');
  await expect(visitor.getByText('Festival sabahdır')).toBeVisible();
  await expect(visitor.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(visitor.getByRole('heading', { name: /^Arxivinizdə foto/ })).toHaveCount(0);
  await choose(/Standarta qaytar/);
  await expect(status()).toHaveText('Standart görünüş');
  await visitor.goto('/');
  await expect(visitor.getByRole('heading', { name: /^Arxivinizdə foto/ })).toBeVisible();
  await expect(visitor.getByText('Festival sabahdır')).toHaveCount(0);
});

test('a list page keeps its list among the blocks', async () => {
  await page.goto('/cms/sehifeler/ashiqs');
  await page.getByRole('button', { name: '+ Blok əlavə et' }).click();
  await page.getByRole('menuitem', { name: 'Sitat' }).click();
  await page.getByLabel('Mətn *').fill('Ustadlar haqqında');
  await publish();
  await visitor.goto('/ashiqlar');
  await expect(visitor.getByRole('heading', { level: 1 })).toHaveText('Aşıqlar ensiklopediyası');
  await expect(visitor.getByText('«Ustadlar haqqında»')).toBeVisible();
  await choose(/Standarta qaytar/);
  await expect(status()).toHaveText('Standart görünüş');
});

test('a theme: refused when unreadable, published, brought back', async () => {
  const bg = () => visitor.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.goto('/cms/tema');
  await page.getByRole('textbox', { name: 'Mətn: rəngin kodu', exact: true }).fill('#d0c8b8');
  await page.getByRole('button', { name: 'Dərc et' }).click();
  await expect(page.getByText('Oxunmayan rənglərlə dərc etmək olmaz')).toBeVisible();
  await visitor.goto('/');
  expect(await bg()).toBe('rgb(250, 249, 246)');

  await page.getByRole('button', { name: 'Gecə' }).click();
  await publish();
  await visitor.reload();
  expect(await bg()).toBe('rgb(20, 27, 26)');
  // The office keeps its own colours.
  await page.reload();
  await expect(page.locator('.cms-root')).toHaveCSS('background-color', 'rgb(250, 249, 246)');

  await page.getByRole('button', { name: 'Nar', exact: true }).click();
  await publish();
  await visitor.reload();
  expect(await bg()).toBe('rgb(253, 249, 246)');
  await choose(/Əvvəlki versiya/);
  await expect(page.getByText('Versiya qaytarıldı')).toBeVisible();
  await visitor.reload();
  expect(await bg()).toBe('rgb(20, 27, 26)');
  await choose(/Standarta qaytar/);
  await expect(status()).toHaveText('Standart görünüş');
  await visitor.reload();
  expect(await bg()).toBe('rgb(250, 249, 246)');
});

test('the main menu: a renamed and a hidden section', async () => {
  await page.goto('/cms/menyu');
  await block('Havalar').click();
  await page.getByLabel('Ad', { exact: true }).fill('Saz havaları');
  await page.getByRole('listitem').filter({ hasText: '/tedris' }).getByRole('checkbox', { name: 'Görünür' }).uncheck();
  await publish();
  await visitor.goto('/');
  const nav = visitor.locator('header nav');
  await expect(nav.getByText('Saz havaları')).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Tədris', exact: true })).toHaveCount(0);
  await choose(/Standarta qaytar/);
  await expect(status()).toHaveText('Standart görünüş');
});
