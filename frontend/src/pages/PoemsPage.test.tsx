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
    for (const x of ['Qoşma', 'Şeir A', 'Mənbə yoxlanılır', 'Nümunə']) expect(within(card).getByText(x)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Mövzu üzrə axtarış' }));
    const groups = (await screen.findAllByRole('heading', { level: 2 })).filter((h) => !['Filtrlər', 'Nəticələr'].includes(h.textContent));
    expect(groups.map((g) => g.textContent)).toEqual(['Hikmət', 'Vətən']);
  });

  it('shows empty and error states', async () => {
    mockApi({ ...names, '/poems?genre=qosma&limit=24': page([]) });
    const filtered = renderWithApp(<PoemsPage />, { route: '/seirler?genre=qosma' });
    expect(await screen.findByText('Bu filtrlərlə heç nə tapılmadı.')).toBeTruthy();
    filtered.unmount();
    // Ganjali 25.12: with no poem at all it is the section that is not ready.
    mockApi({ ...names, '/poems?limit=24': page([]) });
    const { unmount } = renderWithApp(<PoemsPage />, { route: '/seirler' });
    expect(await screen.findByRole('heading', { name: 'Şeirlər hazırlanır' })).toBeTruthy();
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

  it('changes the size of the letters and copies the text with its title and author', async () => {
    mockApi({ '/poems/a': poem('a', 'Şeir A', { text: { original: 'Birinci misra', transcription: null, normalized: null, published: null, variants: [] } }) });
    const user = userEvent.setup();
    const { container } = renderWithApp(ui, { route: '/seir/a' });
    const larger = await screen.findByRole('button', { name: 'Şrifti böyüt' });
    const size = () => container.querySelector<HTMLElement>('.poem-card')?.style.getPropertyValue('--verse');
    expect(size()).toBe('1.75rem');
    await user.click(larger);
    expect(size()).toBe('2.125rem');
    expect((larger as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Mətni kopyala' }));
    expect(await screen.findByText('Kopyalandı')).toBeTruthy();
    expect(await navigator.clipboard.readText()).toBe('Şeir A\n\nBirinci misra\n\nNümunə aşıq 1');
  });

  it('says the text is pending when there is none, and handles 404', async () => {
    mockApi({ '/poems/a': poem('a', 'Şeir A') });
    const { unmount } = renderWithApp(ui, { route: '/seir/a' });
    expect(await screen.findByText('Mətn əlavə olunacaq.')).toBeTruthy();
    expect(screen.queryByRole('tab')).toBeNull();
    unmount();
    mockApi({});
    renderWithApp(ui, { route: '/seir/yoxdur' });
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('404 Bu səhifə tapılmadı');
  });
});
