import { expect, test, type Page } from '@playwright/test';
import { KINDS, NEW_FIELDS, type Kind } from '../src/features/cms/model';
import { publicPath } from '../src/features/cms/seoPaths';
import { signIn } from './signIn';

// From a draft to the site (Definition of done): every kind is refused while
// something required is missing, goes through the stages by the buttons of
// the editor and is then seen by a visitor; and the way back: the trash.
// save.pw.ts fills the forms by hand; here the fields come through the API.
const RUN = process.env.E2E_RUN ?? 'e2e';
const NAME: Partial<Record<Kind, string>> = { ashiq: 'displayName', hava: 'name', place: 'name', instrument: 'name', glossary: 'term' };
const title = (k: Kind) => `Dərc ${k} ${RUN}`;
const id = (k: Kind) => ids[k] ?? '';
const ids: Partial<Record<Kind, string>> = {};

// What a finished item needs besides its name, a source and rights.
const NEEDS: Partial<Record<Kind, () => Record<string, unknown>>> = {
  ashiq: () => ({ role: 'ifaci' }),
  poem: () => ({ text: { original: null, transcription: null, normalized: null, published: 'Birinci misra\nİkinci misra', variants: [] } }),
  publication: () => ({ type: 'meqale', authors: ['Sınaq müəllifi'] }),
  media: () => ({ kind: 'video', author: 'Sınaq müəllifi', license: 'CC BY 4.0', youtube: { id: 'dQw4w9WgXcQ' } }),
  notation: () => ({ havaId: id('hava') }),
  place: () => ({ level: 'kend', lat: 40.2, lon: 45.6 }),
  news: () => ({ date: '2026-12-24', body: 'Xəbərin mətni', lead: 'Qısa' }),
  lesson: () => ({ steps: ['Birinci addım'] }),
  page: () => ({ section: 'haqqinda', body: 'Səhifənin mətni' }),
  glossary: () => ({ definition: 'Terminin izahı' }),
};
// Without these the database takes not even a draft.
const START: Partial<Record<Kind, Record<string, unknown>>> = { ashiq: { role: 'ifaci' }, place: { level: 'kend' }, media: { kind: 'video' }, page: { section: 'haqqinda' } };
// Those the others stand on come first.
const ORDER: Kind[] = ['source', 'place', 'ashiq', 'hava', ...KINDS.filter((k) => !['source', 'place', 'ashiq', 'hava'].includes(k))];

test.describe.configure({ mode: 'serial', timeout: 60_000 });
let page: Page;
let visitor: Page;
let csrf = '';

async function call(method: string, path: string, data?: unknown) {
  const res = await page.request.fetch(`/api/v1/cms${path}`, { method, data, headers: { 'X-CSRF-Token': csrf, Origin: new URL(page.url()).origin } });
  expect(res.ok(), `${method} ${path}: ${await res.text()}`).toBe(true);
  return res.status() === 204 ? null : ((await res.json()) as { id: string; rev: number });
}

test.beforeAll(async ({ browser }) => {
  page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  visitor = await (await browser.newContext()).newPage();
  await signIn(page, 'demo-admin@goyce.local');
  csrf = ((await (await page.request.get('/api/v1/cms/session')).json()) as { user: { csrfToken: string } }).user.csrfToken;
});
test.afterAll(async () => {
  await page.context().close();
  await visitor.context().close();
});

for (const kind of ORDER) {
  test(`${kind}: refused half-done, published when ready, seen by a visitor`, async () => {
    const slug = `derc-${kind}-${RUN}`;
    const named = { slug, [NAME[kind] ?? 'title']: title(kind) };
    const editorial = { sourceStatus: 'checking', rights: 'unknown', editorNote: null, sourceIds: [] as string[], isSample: false };
    const made = await call('POST', `/items/${kind}`, { editorial, fields: { ...NEW_FIELDS[kind], ...named, ...START[kind] }, relations: [] });
    if (!made) throw new Error('nothing made');
    ids[kind] = made.id;

    // Not one button leads to the site while the rights are unknown.
    for (const to of ['in_edit', 'in_review', 'approved']) await call('POST', `/items/${kind}/${made.id}/workflow`, { to });
    await page.goto(`/cms/material/${kind}/${made.id}`);
    const publish = page.getByRole('button', { name: /^Dərc et/ });
    if (await publish.isEnabled()) {
      await publish.click();
      await expect(page.getByRole('alert').first()).toContainText(/doldurun|lazımdır/);
    }
    await page.goto(`/cms/material/${kind}/${made.id}`);
    await expect(publish).toBeVisible(); // still not on the site

    const now = await call('GET', `/items/${kind}/${made.id}`);
    const author = kind === 'poem' ? [{ id: '', type: 'author_of', from: { kind: 'ashiq', id: id('ashiq') }, to: { kind, id: made.id }, sourceId: id('source'), status: 'confirmed', note: null }] : undefined;
    await call('PUT', `/items/${kind}/${made.id}`, {
      editorial: { ...editorial, rights: 'open', sourceIds: kind === 'source' ? [] : [id('source')] },
      fields: { ...NEW_FIELDS[kind], ...named, ...NEEDS[kind]?.() },
      ...(author ? { incoming: author } : {}),
      rev: now?.rev,
    });
    await page.reload();
    await publish.click();
    await expect(page.locator('.cms-toast').last()).toContainText('Dərc olunub');

    const path = publicPath(kind, slug);
    if (path) {
      expect((await visitor.request.get(path)).status()).toBe(200);
      await visitor.goto(path);
      await expect(visitor.locator('#root h1')).toHaveText(title(kind));
      // No longer a draft (the list beside may have some).
      await expect(visitor.locator('.phead').getByText('Yoxlanılır', { exact: true })).toHaveCount(0);
    } else if (kind === 'page') {
      expect(((await (await visitor.request.get(`/api/v1/pages/${slug}`)).json()) as { title: string }).title).toBe(title(kind));
    } else if (kind === 'notation') {
      await visitor.goto('/notlar');
      await expect(visitor.getByText(title(kind))).toBeVisible();
    }
  });
}

test('the trash: thrown away, gone from the site, brought back from «Zibil»', async () => {
  const slug = `derc-news-${RUN}`;
  // What is on the site is taken off it first: the trash refuses it.
  await call('POST', `/items/news/${id('news')}/workflow`, { to: 'archived' });
  await expect.poll(async () => (await visitor.request.get(`/api/v1/news/${slug}`)).status(), { timeout: 40_000 }).toBe(404);
  await call('DELETE', `/items/news/${id('news')}`);
  await page.goto('/cms/zibil');
  await page.getByRole('button', { name: `Bərpa et: ${title('news')}` }).click();
  await expect(page.locator('.cms-toast').last()).toContainText(`Bərpa olundu: ${title('news')}`);
  await expect(page.getByRole('button', { name: `Bərpa et: ${title('news')}` })).toHaveCount(0);
  const back = await call('GET', `/items/news/${id('news')}`);
  expect((back as unknown as { workflow: string }).workflow).toBe('draft'); // it comes back unpublished
});
