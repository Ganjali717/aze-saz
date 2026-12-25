import { screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { InstrumentDetail } from '../api/types';
import { ashiqCard, editorial, havaCard, page } from '../test/fixtures';
import { mockApi } from '../test/mockApi';
import { renderWithApp } from '../test/render';
import { markEditor } from '../lib/editorHere';
import { InstrumentPage } from './InstrumentPage';
import { InstrumentsPage } from './InstrumentsPage';

const saz: InstrumentDetail = {
  ...editorial,
  id: 'instrument-saz',
  slug: 'saz',
  name: 'Saz',
  altNames: [],
  summary: 'Simli alət.',
  description: null,
  history: null,
  tradition: null,
  strings: null,
  frets: null,
  images: [],
  ashiqs: [],
  havas: [],
  media: [],
  sources: [],
  parts: [{ key: 'qol', name: 'Qol', description: 'Sazın boyun hissəsi.' }],
};

describe('InstrumentsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('offers each instrument and the dress as a card', async () => {
    mockApi({ '/instruments': page([saz, { ...saz, id: 'i2', slug: 'balaban', name: 'Balaban', summary: null, altNames: ['Yasti balaban'] }, { ...saz, id: 'i3', slug: 'qaval', name: 'Qaval' }]) });
    renderWithApp(<InstrumentsPage />);
    const [first, second, third, dress] = (await screen.findAllByRole('article')) as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
    expect(within(third).queryByText('3D')).toBeNull();
    expect(within(first).getByRole('link', { name: 'Saz' }).getAttribute('href')).toBe('/ashiq-aletleri/saz');
    expect(within(first).getByText('Simli alət.')).toBeTruthy();
    expect(within(first).getByText('3D')).toBeTruthy();
    expect(within(first).getByText('Mənbə yoxlanılır')).toBeTruthy();
    expect(within(second).getByText('Yasti balaban')).toBeTruthy();
    expect(within(second).getByText('3D')).toBeTruthy();
    expect(within(dress).getByRole('link', { name: 'Aşıq geyimi' }).getAttribute('href')).toBe('/ashiq-geyimi');
  });

  it('says so when there are none, and tells an editor where they are added', async () => {
    mockApi({ '/instruments': page([]) });
    const { unmount } = renderWithApp(<InstrumentsPage />);
    expect(await screen.findByText(/^Alətlər haqqında məlumat hazırlanır/)).toBeTruthy();
    expect(screen.queryByText('Bu filtrlərlə heç nə tapılmadı.')).toBeNull();
    expect(screen.queryByRole('note')).toBeNull();
    expect(screen.getByRole('link', { name: 'Aşıq geyimi' })).toBeTruthy();
    unmount();
    markEditor(true);
    const editor = renderWithApp(<InstrumentsPage />);
    expect((await screen.findByRole('note')).textContent).toContain('CMS-də, «Aşıq alətləri» bölməsində');
    expect(screen.getByRole('link', { name: 'Alət əlavə et' }).getAttribute('href')).toBe('/cms/yeni/instrument');
    markEditor(false);
    editor.unmount();
  });

  it('shows an error state', async () => {
    mockApi({ '/instruments': { status: 500 } });
    renderWithApp(<InstrumentsPage />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText(/məlumat hazırlanır/)).toBeNull();
  });
});

describe('InstrumentPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const ui = (
    <Routes>
      <Route path="/ashiq-aletleri/:slug" element={<InstrumentPage />} />
    </Routes>
  );

  it('shows parts, and leaves out facts that are not known', async () => {
    mockApi({ '/instruments/saz': saz });
    renderWithApp(ui, { route: '/ashiq-aletleri/saz' });
    expect(await screen.findByText('Sazın boyun hissəsi.')).toBeTruthy();
    expect(screen.queryByText('Məlum deyil')).toBeNull();
    expect(screen.queryByText('Simlərin sayı')).toBeNull();
  });

  it('shows only the parts of the page there is something for', async () => {
    mockApi({ '/instruments/saz': saz });
    const { unmount } = renderWithApp(ui, { route: '/ashiq-aletleri/saz' });
    await screen.findByRole('heading', { level: 1, name: 'Saz' });
    expect(screen.queryByRole('heading', { name: /Təsvir|Tarixi|Video və audio|havalar|aşıqlar|Mənbələr/ })).toBeNull();
    unmount();
    mockApi({
      '/instruments/saz': {
        ...saz, description: 'Təsvir mətni', history: 'Tarix mətni', ashiqs: [ashiqCard('a', 'Aşıq A')], havas: [havaCard('h', 'Hava H')],
        sources: [{ ...editorial, id: 's', slug: 's', title: 'Mənbə S', type: null, citation: null, url: null }],
      },
    });
    renderWithApp(ui, { route: '/ashiq-aletleri/saz' });
    for (const name of ['Təsvir', 'Tarixi', 'Bu alətdə çalınan havalar', 'Bu aləti çalan aşıqlar', 'Mənbələr']) expect(await screen.findByRole('heading', { level: 2, name })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Hava H' }).getAttribute('href')).toBe('/hava/h');
    expect(screen.getByText('Mənbə S')).toBeTruthy();
  });

  it('shows 404 for an unknown instrument', async () => {
    mockApi({});
    renderWithApp(ui, { route: '/ashiq-aletleri/yoxdur' });
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('404 Bu səhifə tapılmadı');
  });
});
