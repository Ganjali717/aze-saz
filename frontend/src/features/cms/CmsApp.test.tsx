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
});

describe('CMS', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks for e-mail, password and the authenticator code without a session', async () => {
    const calls = mockApi({ '/cms/session': { status: 401 } });
    renderWithApp(cmsRoutes, { route: '/cms/login' });
    expect(await screen.findByRole('heading', { name: 'Redaktor girişi' })).toBeTruthy();
    expect(screen.getByLabelText('E-poçt')).toBeTruthy();
    expect(screen.getByLabelText('Parol').getAttribute('type')).toBe('password');
    // The code comes second; nothing is sent before it.
    fireEvent.change(screen.getByLabelText('E-poçt'), { target: { value: 'a@test.az' } });
    fireEvent.change(screen.getByLabelText('Parol'), { target: { value: crypto.randomUUID() } });
    fireEvent.click(screen.getByRole('button', { name: 'Davam et' }));
    expect(await screen.findByRole('heading', { name: 'Təsdiq kodu' })).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Autentifikator kodu (6 rəqəm)' })).getAllByRole('textbox')).toHaveLength(6);
    fireEvent.click(screen.getByRole('button', { name: 'Daxil ol' }));
    expect(screen.getByRole('alert').textContent).toBe('Kodun 6 rəqəmini də yazın.');
    expect(calls).not.toContain('/cms/login');
  });

  it('shows the desk with workflow chips; a content editor cannot publish', async () => {
    mockApi({ '/cms/session': session, '/cms/items': { items: [item('a', 'in_review'), item('b', 'draft')], nextCursor: null } });
    renderWithApp(cmsRoutes, { route: '/cms/material' });
    expect(await screen.findByRole('heading', { name: 'Materiallar' })).toBeTruthy();
    expect(screen.getByText('Bu rol dərc edə bilməz — yalnız elmi redaktor və ya baş administrator.')).toBeTruthy();
    const rowA = (await screen.findByText('Aşıq a')).closest('tr') as HTMLElement;
    expect(within(rowA).getByText('Elmi yoxlamada').classList.contains('cur')).toBe(true);
    // in_review → approved needs the publish right.
    expect(within(rowA).getByRole<HTMLButtonElement>('button', { name: 'İrəli →' }).disabled).toBe(true);
    const rowB = screen.getByText('Aşıq b').closest('tr') as HTMLElement;
    expect(within(rowB).getByRole<HTMLButtonElement>('button', { name: 'İrəli →' }).disabled).toBe(false);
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
      '/cms/trash': { items: [entry] },
      '/cms/trash/ashiq/ashiq-x/restore': { kind: 'ashiq', id: 'ashiq-x' },
    });
    vi.stubGlobal('confirm', () => true);
    renderWithApp(cmsRoutes, { route: '/cms/zibil' });
    const row = (await screen.findByText('Aşıq x')).closest('tr') as HTMLElement;
    expect(within(row).queryByRole('button', { name: 'Həmişəlik sil' })).toBeNull();
    fireEvent.click(within(row).getByRole('button', { name: 'Bərpa et' }));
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
      '/cms/redirects': { items: [{ id: 1, from: '/kohne', to: '/ashiq/yeni', note: 'slug: kohne → yeni', actorEmail: 'sci@test.az', createdAt: '2026-12-22T08:00:00Z' }] },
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
  it('opens on the dashboard with counts for the role', async () => {
    mockApi({
      '/cms/session': session,
      '/cms/dashboard': { dashboard: { workflow: { draft: 4, published: 9 }, byKind: { ashiq: { draft: 4, published: 9 } }, newInbox: 2, trash: null, redirects: null, recentAudit: [] } },
    });
    renderWithApp(cmsRoutes, { route: '/cms' });
    expect(await screen.findByRole('heading', { name: 'Bu gün nə gözləyir' })).toBeTruthy();
    const inbox = screen.getByRole('link', { name: /Yeni təqdimatlar/ });
    expect(inbox.textContent).toContain('2');
    expect(screen.queryByRole('link', { name: /Zibil qutusu/ })?.closest('.cms-tiles')).toBeFalsy();
  });
  it('edits the topbar links as a super admin', async () => {
    const adminS = { user: { ...session.user, role: 'super_admin' } };
    mockApi({
      '/cms/session': adminS,
      '/cms/settings/menu': { value: {}, updatedAt: '0001-01-01T00:00:00Z', actorEmail: '' },
      '/cms/settings/topbar': { value: { links: [{ label: { az: 'Festival' }, to: 'https://festival.example.az' }] }, updatedAt: '2026-12-22T08:00:00Z', actorEmail: 'a@test.az' },
    });
    renderWithApp(cmsRoutes, { route: '/cms/menyu' });
    expect(await screen.findByRole('heading', { name: 'Menyu, alt və üst zolaq' })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Üst zolaq' }));
    expect(await screen.findByDisplayValue('https://festival.example.az')).toBeTruthy();
    expect(screen.getByDisplayValue('Festival')).toBeTruthy();
  });
});
