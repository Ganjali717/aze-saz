import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, poem } from '../test/fixtures';
import { mockApi } from '../test/mockApi';
import { renderWithApp } from '../test/render';
import { PoemPage } from './PoemPage';
import { PoemsPage } from './PoemsPage';

const names = { '/ashiqs?limit=100': page([]), '/havas?limit=100': page([]) };

describe('PoemsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders poems and groups them by topic', async () => {
    mockApi({
      ...names,
      '/poems?limit=24': page([poem('a', 'Şeir A', { topic: 'Vətən' }), poem('b', 'Şeir B', { topic: 'Hikmət' })], {
        facets: { topic: [{ value: 'Hikmət', count: 1 }, { value: 'Vətən', count: 1 }] },
      }),
    });
    renderWithApp(<PoemsPage />, { route: '/seirler' });
    const card = (await screen.findAllByRole('article'))[0] as HTMLElement;
    expect(within(card).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Qoşma', 'Vətən', 'Mənbə yoxlanılır', 'Nümunə']);
    await userEvent.click(screen.getByRole('button', { name: 'Mövzu üzrə axtarış' }));
    const groups = (await screen.findAllByRole('heading', { level: 2 })).filter((h) => !['Filtrlər', 'Nəticələr'].includes(h.textContent));
    expect(groups.map((g) => g.textContent)).toEqual(['Hikmət', 'Vətən']);
  });

  it('shows empty and error states', async () => {
    mockApi({ ...names, '/poems?limit=24': page([]) });
    const { unmount } = renderWithApp(<PoemsPage />, { route: '/seirler' });
    expect(await screen.findByText('Bu filtrlərlə heç nə tapılmadı.')).toBeTruthy();
    unmount();
    mockApi({ ...names, '/poems?limit=24': { status: 500 } });
    renderWithApp(<PoemsPage />, { route: '/seirler' });
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});

describe('PoemPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const ui = (
    <Routes>
      <Route path="/seir/:slug" element={<PoemPage />} />
    </Routes>
  );

  it('shows only the text layers that exist', async () => {
    mockApi({
      '/poems/a': poem('a', 'Şeir A', {
        text: { original: 'Orijinal mətn', transcription: null, normalized: 'Müasir mətn', published: null, variants: [{ sourceId: 'source-1', text: 'Variant mətn' }] },
      }),
    });
    renderWithApp(ui, { route: '/seir/a' });
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Orijinal', 'Müasir yazı', 'Variantlar']);
    expect(screen.getByRole('tabpanel').textContent).toBe('Orijinal mətn');
    await userEvent.click(screen.getByRole('tab', { name: 'Variantlar' }));
    expect(screen.getByRole('tabpanel').textContent).toContain('Variant mətn');
    expect(screen.getByRole('link', { name: 'Nümunə aşıq 1' }).getAttribute('href')).toBe('/ashiq/numune-asiq-1');
  });

  it('says the text is pending when there is none, and handles 404', async () => {
    mockApi({ '/poems/a': poem('a', 'Şeir A') });
    const { unmount } = renderWithApp(ui, { route: '/seir/a' });
    expect(await screen.findByText('Mətn mənbə ilə yoxlandıqdan sonra əlavə ediləcək.')).toBeTruthy();
    expect(screen.queryByRole('tab')).toBeNull();
    unmount();
    mockApi({});
    renderWithApp(ui, { route: '/seir/yoxdur' });
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('404');
  });
});
