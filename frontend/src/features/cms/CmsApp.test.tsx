import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '../../test/mockApi';
import { renderWithApp } from '../../test/render';
import { CmsApp } from './CmsApp';

const cmsRoutes = (
  <Routes>
    <Route path="/cms/*" element={<CmsApp />} />
  </Routes>
);

const session = { user: { id: 'u1', email: 'editor@test.az', role: 'content_editor', csrfToken: 'x' } };
const item = (id: string, workflow: string) => ({
  kind: 'ashiq',
  id,
  slug: id,
  title: `Aşıq ${id}`,
  workflow,
  sourceStatus: 'checking',
  rights: 'open',
  isSample: false,
  updatedAt: '2026-12-21T00:00:00Z',
  assignee: null,
  tags: [],
  filled: 50,
  missingRequired: [],
  missingRecommended: [],
  detail: {},
});

describe('CMS', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks for e-mail, password and the authenticator code without a session', async () => {
    const calls = mockApi({ '/cms/session': { status: 401 }, '/cms/login/start': { next: 'code' } });
    renderWithApp(cmsRoutes, { route: '/cms/login' });
    expect(await screen.findByRole('heading', { name: 'Redaktor girişi' })).toBeTruthy();
    expect(screen.getByLabelText('E-poçt')).toBeTruthy();
    expect(screen.getByLabelText('Parol').getAttribute('type')).toBe('password');
    // The code comes second; nobody signs in before it.
    fireEvent.change(screen.getByLabelText('E-poçt'), { target: { value: 'a@test.az' } });
    fireEvent.change(screen.getByLabelText('Parol'), { target: { value: crypto.randomUUID() } });
    fireEvent.click(screen.getByRole('button', { name: 'Davam et' }));
    expect(await screen.findByRole('heading', { name: 'Təsdiq kodu' })).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Autentifikator kodu (6 rəqəm)' })).getAllByRole('textbox')).toHaveLength(6);
    fireEvent.click(screen.getByRole('button', { name: 'Daxil ol' }));
    expect(screen.getByRole('alert').textContent).toBe('Kodun 6 rəqəmini də yazın.');
    expect(calls).not.toContain('/cms/login');
  });

  it('lists materials with counts, stage, assignee and completeness', async () => {
    const items = [
      { ...item('a', 'in_review'), assignee: { id: 'u1', email: 'editor@test.az' }, filled: 70, missingRequired: ['sources'], missingRecommended: ['bio'] },
      { ...item('b', 'draft'), assignee: { id: 'u2', email: 'nigar.memmedova@test.az' } },
    ];
    const calls = mockApi({
      '/cms/session': session,
      '/cms/items': { items, total: 1278, page: 1, pageSize: 50, counts: { ashiq: 2, poem: 1276 } },
      '/cms/editors': { editors: [{ id: 'u1', email: 'editor@test.az' }, { id: 'u2', email: 'nigar.memmedova@test.az' }], tags: [] },
    });
    renderWithApp(cmsRoutes, { route: '/cms/material?workflow=in_review' });
    expect(await screen.findByRole('heading', { name: 'Materiallar' })).toBeTruthy();
    const rowA = (await screen.findByText('Aşıq a')).closest('tr') as HTMLElement;
    expect(within(rowA).getByText('Elmi yoxlama').className).toBe('cms-status in_review');
    expect(within(rowA).getByText('Siz')).toBeTruthy();
    expect(within(rowA).getByRole('img').getAttribute('aria-label')).toBe('70%. Dərc üçün lazımdır: Mənbələr. Tövsiyə olunur: Tərcümeyi-hal');
    expect(within(screen.getByText('Aşıq b').closest('tr') as HTMLElement).getByText('Nigar M.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hamısı 1\u00a0278' }).getAttribute('aria-pressed')).toBe('true');
    expect(calls).toContain('/cms/items?page=1&pageSize=50&workflow=in_review');
    // The filter menu shows and changes the choice.
    fireEvent.click(screen.getByRole('button', { name: /^Status: Elmi yoxlama/ }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Qaralama' }));
    await waitFor(() => { expect(calls).toContain('/cms/items?page=1&pageSize=50&workflow=draft'); });
    fireEvent.click(screen.getByRole('button', { name: 'Filtrləri təmizlə' }));
    await waitFor(() => { expect(calls).toContain('/cms/items?page=1&pageSize=50'); });
  });

  it('answers without a database with a clear note', async () => {
    mockApi({ '/cms/session': { status: 503 } });
    renderWithApp(cmsRoutes, { route: '/cms' });
    expect(await screen.findByText(/CMS üçün verilənlər bazası lazımdır/)).toBeTruthy();
  });
  it('lists the trash; a science editor restores, only a super admin purges', async () => {
    const entry = { kind: 'ashiq', id: 'ashiq-x', title: 'Aşıq x', actorEmail: 'sci@test.az', deletedAt: '2026-12-22T08:00:00Z' };
    const sci = { user: { ...session.user, role: 'science_editor' } };
    const calls = mockApi({
      '/cms/session': sci,
      '/cms/trash': { items: [entry], total: 1, page: 1, pageSize: 50 },
      '/cms/trash/ashiq/ashiq-x/restore': { kind: 'ashiq', id: 'ashiq-x' },
    });
    vi.stubGlobal('confirm', () => true);
    renderWithApp(cmsRoutes, { route: '/cms/zibil' });
    const row = (await screen.findByText('Aşıq x')).closest('tr') as HTMLElement;
    expect(within(row).queryByRole('button', { name: /^Həmişəlik sil/ })).toBeNull();
    fireEvent.click(within(row).getByRole('button', { name: 'Bərpa et: Aşıq x' }));
    expect(await screen.findByText('Bərpa olundu: Aşıq x')).toBeTruthy();
    expect(calls).toContain('/cms/trash/ashiq/ashiq-x/restore');
  });

  it('shows versions with the difference to the current state and restores one', async () => {
    const doc = {
      kind: 'ashiq', id: 'ashiq-a', workflow: 'in_edit', updatedAt: '2026-12-22T08:00:00Z', nextStates: [],
      editorial: { sourceStatus: 'checking', rights: 'open', editorNote: null, sourceIds: [], isSample: false },
      fields: { id: 'ashiq-a', slug: 'a', displayName: 'İki' }, relations: [],
    };
    const calls = mockApi({
      '/cms/session': session,
      '/cms/items/ashiq/ashiq-a': doc,
      '/cms/items/ashiq/ashiq-a/versions': { items: [
        { n: 2, action: 'item_updated', actorEmail: 'editor@test.az', savedAt: '2026-12-22T08:00:00Z' },
        { n: 1, action: 'item_created', actorEmail: 'editor@test.az', savedAt: '2026-12-22T07:00:00Z' },
      ] },
      '/cms/items/ashiq/ashiq-a/versions/1': { version: { n: 1, action: 'item_created', actorEmail: 'editor@test.az', savedAt: '2026-12-22T07:00:00Z' }, diff: { displayName: ['Bir', 'İki'] } },
      '/cms/items/ashiq/ashiq-a/versions/1/restore': doc,
    });
    vi.stubGlobal('confirm', () => true);
    renderWithApp(cmsRoutes, { route: '/cms/material/ashiq/ashiq-a' });
    const v1 = await screen.findByRole('button', { name: /№1/ });
    expect(screen.getByRole('button', { name: /№2/ }).textContent).toContain('cari');
    fireEvent.click(v1);
    expect(await screen.findByText('Bir')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bu versiyanı bərpa et' }));
    await waitFor(() => {
      expect(calls).toContain('/cms/items/ashiq/ashiq-a/versions/1/restore');
    });
  });
  it('manages redirects and rebuilds the sitemap', async () => {
    const sci = { user: { ...session.user, role: 'science_editor' } };
    const calls = mockApi({
      '/cms/session': sci,
      '/cms/redirects': { items: [{ id: 1, from: '/kohne', to: '/ashiq/yeni', note: 'slug: kohne → yeni', actorEmail: 'sci@test.az', createdAt: '2026-12-22T08:00:00Z' }], total: 1, page: 1, pageSize: 50 },
      '/cms/sitemap': { urls: 120, builtAt: '2026-12-22T08:00:00Z', url: 'https://goycheashig.az/sitemap.xml' },
      '/cms/sitemap/rebuild': { urls: 121, builtAt: '2026-12-22T09:00:00Z', url: 'https://goycheashig.az/sitemap.xml' },
    });
    renderWithApp(cmsRoutes, { route: '/cms/seo' });
    expect(await screen.findByText('/kohne')).toBeTruthy();
    expect(await screen.findByText('120')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Yenidən qur' }));
    expect(await screen.findByText('121')).toBeTruthy();
    expect(calls).toContain('/cms/sitemap/rebuild');
  });
  it('opens on the board, without buttons for what the role may not do', async () => {
    const card = { kind: 'glossary', id: 'g1', slug: 'g1', title: 'Şah pərdə', workflow: 'in_review', updatedAt: '', stageAt: new Date(Date.now() - 4 * 86_400_000 - 1000).toISOString(), assignee: null, tags: [], filled: 100, missingRequired: [], missingRecommended: [], detail: {}, comments: 2, late: true, next: [] };
    mockApi({
      '/cms/session': session,
      '/cms/dashboard': { dashboard: { workflow: { in_review: 1 }, byKind: {}, newInbox: 2, trash: null, redirects: null, recentAudit: [] } },
      '/cms/board': { columns: [{ workflow: 'draft', total: 1163, items: [] }, { workflow: 'in_review', total: 1, items: [card] }], publishedWeek: 6, online: [] },
    });
    renderWithApp(cmsRoutes, { route: '/cms' });
    const review = await screen.findByRole('region', { name: 'Elmi yoxlama' });
    expect(within(review).getByText('4 gündür gözləyir · 2 şərh')).toBeTruthy();
    expect(within(review).queryByRole('button')).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Qaralama' })).getByText(/^1\s163$/)).toBeTruthy();
  });
  it('edits the topbar links as a super admin', async () => {
    const adminS = { user: { ...session.user, role: 'super_admin' } };
    mockApi({
      '/cms/session': adminS,
      '/cms/site/topbar': { doc: { key: 'topbar', draft: null, live: { links: [{ label: { az: 'Festival' }, to: 'https://festival.example.az' }] }, rev: 1, published: 1 }, versions: [] },
    });
    renderWithApp(cmsRoutes, { route: '/cms/ust-zolaq' });
    expect(await screen.findByRole('heading', { name: 'Üst zolaq', level: 1 })).toBeTruthy();
    expect(await screen.findByDisplayValue('https://festival.example.az')).toBeTruthy();
    expect(screen.getByDisplayValue('Festival')).toBeTruthy();
  });
});
