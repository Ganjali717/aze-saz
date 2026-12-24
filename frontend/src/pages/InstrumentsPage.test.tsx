import { screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Instrument } from '../api/types';
import { editorial, page } from '../test/fixtures';
import { mockApi } from '../test/mockApi';
import { renderWithApp } from '../test/render';
import { InstrumentPage } from './InstrumentPage';
import { InstrumentsPage } from './InstrumentsPage';

const saz: Instrument = {
  ...editorial,
  id: 'instrument-saz',
  slug: 'saz',
  name: 'Saz',
  altNames: [],
  tradition: null,
  strings: null,
  frets: null,
  images: [],
  parts: [{ key: 'qol', name: 'Qol', description: 'Sazın boyun hissəsi.' }],
};

describe('InstrumentsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists instruments with the card standard', async () => {
    mockApi({ '/instruments': page([saz]) });
    renderWithApp(<InstrumentsPage />);
    const card = (await screen.findAllByRole('article'))[0] as HTMLElement;
    expect(within(card).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Mənbə yoxlanılır', 'Nümunə']);
  });

  it('shows empty and error states', async () => {
    mockApi({ '/instruments': page([]) });
    const { unmount } = renderWithApp(<InstrumentsPage />);
    expect(await screen.findByText('Bu filtrlərlə heç nə tapılmadı.')).toBeTruthy();
    unmount();
    mockApi({ '/instruments': { status: 500 } });
    renderWithApp(<InstrumentsPage />);
    expect(await screen.findByRole('alert')).toBeTruthy();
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

  it('shows 404 for an unknown instrument', async () => {
    mockApi({});
    renderWithApp(ui, { route: '/ashiq-aletleri/yoxdur' });
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('404 Bu səhifə tapılmadı');
  });
});
