import { screen, within } from '@testing-library/react';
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
    mockApi({ '/cms/session': { status: 401 } });
    renderWithApp(cmsRoutes, { route: '/cms/login' });
    expect(await screen.findByRole('heading', { name: 'Redaktor girişi' })).toBeTruthy();
    expect(screen.getByLabelText('E-poçt')).toBeTruthy();
    expect(screen.getByLabelText('Parol').getAttribute('type')).toBe('password');
    expect(screen.getByLabelText<HTMLInputElement>('Autentifikator kodu (6 rəqəm)').required).toBe(true);
  });

  it('shows the desk with workflow chips; a content editor cannot publish', async () => {
    mockApi({ '/cms/session': session, '/cms/items': { items: [item('a', 'in_review'), item('b', 'draft')], nextCursor: null } });
    renderWithApp(cmsRoutes, { route: '/cms/material' });
    expect(await screen.findByRole('heading', { name: 'Redaksiya iş masası' })).toBeTruthy();
    expect(screen.getByText('Bu rol dərc edə bilməz — yalnız Elmi redaktor / Super Admin.')).toBeTruthy();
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
});
