import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { havaCard, havaDetail, page } from '../test/fixtures';
import { mockApi } from '../test/mockApi';
import { renderWithApp } from '../test/render';
import { HavaPage } from './HavaPage';
import { HavasPage } from './HavasPage';
import { NotationsPage } from './NotationsPage';

const list = page([havaCard('a', 'Hava A', { features: ['audio', 'notation'] }), havaCard('b', 'Hava B', { group: null })], {
  facets: { group: [{ value: 'Qrup I', count: 1 }], performer: [{ value: 'numune-asiq-1', count: 1 }] },
});
const names = { '/ashiqs?limit=100': page([]), '/havas?limit=100': page([]) };

describe('HavasPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders cards, and the passport table with view=passport', async () => {
    mockApi({ ...names, '/havas?limit=24': list });
    renderWithApp(<HavasPage />, { route: '/havalar' });
    expect(await screen.findAllByRole('article')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Hava pasportları' }));
    expect(screen.getByTestId('location').textContent).toBe('/havalar?view=passport');
    const table = await screen.findByRole('table', { name: 'Hava pasportları' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(rows[1] as HTMLElement).getByText('Audio, Not')).toBeTruthy();
    expect(within(rows[2] as HTMLElement).getByText('Qrup məlum deyil')).toBeTruthy();
  });

  it('shows empty and error states', async () => {
    mockApi({ ...names, '/havas?limit=24': page([]) });
    const { unmount } = renderWithApp(<HavasPage />, { route: '/havalar' });
    expect(await screen.findByText('Bu filtrlərlə heç nə tapılmadı.')).toBeTruthy();
    unmount();
    mockApi({ ...names, '/havas?limit=24': { status: 503 } });
    renderWithApp(<HavasPage />, { route: '/havalar' });
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});

describe('HavaPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const ui = (
    <Routes>
      <Route path="/hava/:slug" element={<HavaPage />} />
    </Routes>
  );
  const detail = havaDetail('goyce-gulu', 'Göyçə gülü', {
    durationSec: 200,
    ashiqs: [
      { slug: 'numune-asiq-1', displayName: 'Nümunə aşıq 1', glyph: 'Ə', sourceStatus: 'checking', isSample: true, relation: 'attributed', relationStatus: 'checking' },
      { slug: 'numune-asiq-2', displayName: 'Nümunə aşıq 2', glyph: 'M', sourceStatus: 'confirmed', isSample: true, relation: 'performed', relationStatus: 'confirmed' },
    ],
    counts: { recordings: 0, notations: 1, poems: 0, publications: 0, sources: 0 },
    prev: { slug: 'dubeyt', name: 'Dübeyt' },
    next: { slug: 'qaraci', name: 'Qaraçı' },
  });

  it('shows the passport with dashes, relations apart, the no-recording state and prev/next', async () => {
    mockApi({ '/havas/goyce-gulu': detail });
    renderWithApp(ui, { route: '/hava/goyce-gulu' });
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Göyçə gülü');
    expect(screen.queryByText('Məlum deyil')).toBeNull(); // missing fields read «—» (EM 23.12)
    expect(within(screen.getByRole('region', { name: 'İfaçıları' })).getByRole('link').textContent).toContain('Nümunə aşıq 2');
    expect(within(screen.getByRole('region', { name: 'Aid edildiyi aşıqlar' })).getByRole('link').textContent).toContain('Nümunə aşıq 1');
    // No recording: an empty state with the submit link, no disabled player.
    expect(screen.getByText('Səsyazma hələ əlavə olunmayıb.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Material təqdim et' }).getAttribute('href')).toBe('/haqqinda/teqdim');
    expect(screen.queryByRole('button', { name: 'Dinlə' })).toBeNull();
    expect(screen.getByRole('link', { name: '← Dübeyt' }).getAttribute('href')).toBe('/hava/dubeyt');
  });

  it('an old link with ?tab=not leads to the sheets', async () => {
    mockApi({
      '/havas/goyce-gulu': detail,
      '/havas/goyce-gulu/notations': page([{ ...havaCard('x', 'x'), id: 'n1', slug: 'n1', title: 'Göyçə gülü — not yazısı', havaId: 'hava-goyce-gulu', note: null }]),
    });
    const seen: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) { seen.push(this.id); };
    renderWithApp(ui, { route: '/hava/goyce-gulu?tab=not' });
    expect(await screen.findByText('Göyçə gülü — not yazısı')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Not yazıları' })).getByText('Not faylı tezliklə')).toBeTruthy();
    expect(seen).toEqual(['not']);
  });

  it('shows 404 and API errors', async () => {
    mockApi({});
    const { unmount } = renderWithApp(ui, { route: '/hava/yoxdur' });
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('404 Bu səhifə tapılmadı');
    unmount();
    mockApi({ '/havas/goyce-gulu': { status: 500 } });
    renderWithApp(ui, { route: '/hava/goyce-gulu' });
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});

describe('NotationsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists notations with their hava, and the empty state', async () => {
    mockApi({
      ...names,
      '/notations?limit=24': page([{ ...havaCard('x', 'x'), id: 'n1', slug: 'n1', title: 'Not A', havaId: 'h', note: null, hava: { slug: 'goyce-gulu', name: 'Göyçə gülü' } }]),
    });
    const { unmount } = renderWithApp(<NotationsPage />, { route: '/notlar' });
    expect((await screen.findByRole('link', { name: 'Not A' })).getAttribute('href')).toBe('/hava/goyce-gulu#not');
    unmount();
    mockApi({ ...names, '/notations?limit=24': page([]) });
    renderWithApp(<NotationsPage />, { route: '/notlar' });
    expect(await screen.findByText('Bu filtrlərlə heç nə tapılmadı.')).toBeTruthy();
  });
});
