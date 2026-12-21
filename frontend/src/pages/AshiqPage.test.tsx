import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ashiqDetail, linkedHava, page } from '../test/fixtures';
import { mockApi } from '../test/mockApi';
import { renderWithApp } from '../test/render';
import { AshiqPage } from './AshiqPage';

const ui = (
  <Routes>
    <Route path="/ashiq/:slug" element={<AshiqPage />} />
  </Routes>
);

const detail = ashiqDetail('asiq-m', 'Aşıq M.', {
  teachers: [{ slug: 'asiq-e', displayName: 'Aşıq Ə.', glyph: 'Ə', sourceStatus: 'checking', isSample: true, relation: 'teacher_of', relationStatus: 'checking' }],
  students: [{ slug: 'asiq-i', displayName: 'Aşıq İ.', glyph: 'İ', sourceStatus: 'confirmed', isSample: true, relation: 'teacher_of', relationStatus: 'confirmed' }],
  counts: { poems: 0, havas: 3, media: 0, publications: 0, sources: 0, links: 2 },
});

describe('AshiqPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows facts, teacher → student links and unknowns as unknown', async () => {
    mockApi({ '/ashiqs/asiq-m': detail });
    renderWithApp(ui, { route: '/ashiq/asiq-m' });
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Aşıq M.');
    const facts = screen.getByRole('complementary', { name: 'Əsas məlumatlar' });
    expect(within(facts).getByText('Məlum deyil')).toBeTruthy(); // life years are null
    expect(within(facts).getByRole('link', { name: /Aşıq Ə\./ }).getAttribute('href')).toBe('/ashiq/asiq-e');
    expect(within(facts).getByRole('link', { name: /Aşıq İ\./ }).getAttribute('href')).toBe('/ashiq/asiq-i');
    expect(screen.getByText('Bioqrafiya elmi redaksiya tərəfindən hazırlanır.')).toBeTruthy();
  });

  it('keeps created, performed and attributed havas apart', async () => {
    mockApi({
      '/ashiqs/asiq-m': detail,
      '/ashiqs/asiq-m/havas': page([linkedHava('a', 'Hava A', 'performed'), linkedHava('b', 'Hava B', 'created'), linkedHava('c', 'Hava C', 'attributed')]),
    });
    renderWithApp(ui, { route: '/ashiq/asiq-m' });
    await userEvent.click(await screen.findByRole('tab', { name: /Havalar/ }));
    expect(screen.getByTestId('location').textContent).toBe('/ashiq/asiq-m?tab=havalar');
    const created = await screen.findByRole('region', { name: 'Yaratdığı havalar' });
    expect(within(created).getByRole('link').textContent).toBe('Hava B');
    expect(within(screen.getByRole('region', { name: 'İfa etdiyi havalar' })).getByRole('link').textContent).toBe('Hava A');
    expect(within(screen.getByRole('region', { name: 'Ona aid edilən havalar' })).getByRole('link').textContent).toBe('Hava C');
  });

  it('moves between tabs with arrow keys', async () => {
    mockApi({ '/ashiqs/asiq-m': detail, '/ashiqs/asiq-m/havas': page([]) });
    renderWithApp(ui, { route: '/ashiq/asiq-m' });
    const bio = await screen.findByRole('tab', { name: 'Bioqrafiya' });
    bio.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement?.textContent).toContain('Havalar');
    expect(await screen.findByText('Bu bölmədə hələ material yoxdur.')).toBeTruthy();
  });

  it('shows 404 for an unknown ashiq', async () => {
    mockApi({});
    renderWithApp(ui, { route: '/ashiq/yoxdur' });
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('404');
  });

  it('shows an error with retry', async () => {
    mockApi({ '/ashiqs/asiq-m': { status: 500 } });
    renderWithApp(ui, { route: '/ashiq/asiq-m' });
    expect((await screen.findByRole('alert')).textContent).toContain('Məlumat yüklənmədi.');
  });
});
