// Critical user paths through the real route table and layout, with the API
// mocked at fetch level (EM: vitest/testing-library is enough for e2e).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useRoutes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../app/routes';
import { I18nProvider } from '../i18n/I18nProvider';
import { ashiqCard, ashiqDetail, havaDetail, homeData, linkedHava, page } from './fixtures';
import { mockApi } from './mockApi';
import { sampleMeta } from './render';

function App() {
  return useRoutes(routes);
}

function start(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

const base = {
  '/meta': sampleMeta,
  '/instruments/saz': { status: 404 },
  '/places': page([]),
};

describe('critical paths', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('home → the chain of masters → ashiq → profile → hava passport', async () => {
    mockApi({
      ...base,
      '/home': homeData({}),
      '/lineage': { nodes: [ashiqCard('numune-asiq-1', 'Nümunə aşıq 1'), ashiqCard('numune-asiq-2', 'Nümunə aşıq 2')], edges: [{ from: 'numune-asiq-1', to: 'numune-asiq-2', type: 'teacher_of', status: 'confirmed', source: null }] },
      '/ashiqs/numune-asiq-1': ashiqDetail('numune-asiq-1', 'Nümunə aşıq 1', { counts: { poems: 0, havas: 1, media: 0, publications: 0, sources: 0, links: 0 } }),
      '/ashiqs/numune-asiq-1/havas': page([linkedHava('goyce-gulu', 'Göyçə gülü', 'attributed')]),
      '/havas/goyce-gulu': havaDetail('goyce-gulu', 'Göyçə gülü'),
    });
    start('/');
    const featured = await screen.findByRole('region', { name: 'Söz ustaddan şəyirdə belə keçib' });
    await userEvent.click(await within(within(featured).getByRole('region', { name: 'Nümunə aşıq 1' })).findByRole('link', { name: 'Aşığın səhifəsi' }));
    expect((await screen.findByRole('heading', { level: 1, name: 'Nümunə aşıq 1' })).textContent).toBe('Nümunə aşıq 1');
    await userEvent.click(await screen.findByRole('link', { name: 'Göyçə gülü' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Göyçə gülü' })).toBeTruthy();
    expect(within(screen.getByRole('complementary', { name: 'Qısa məlumat' })).getByRole('heading', { name: 'Pasport' })).toBeTruthy();
  });

  // jsdom is 1024 px wide, so the desktop nav is hidden: go via the menu.
  it('mobile menu → ashiq list → filter by letter', async () => {
    mockApi({
      ...base,
      '/home': homeData(),
      '/ashiqs?limit=24': page([ashiqCard('numune-asiq-8', 'Nümunə aşıq 8'), ashiqCard('numune-asiq-1', 'Nümunə aşıq 1')], { facets: { letter: [{ value: 'Ə', count: 1 }] } }),
      '/ashiqs?letter=%C6%8F&limit=24': page([ashiqCard('numune-asiq-1', 'Nümunə aşıq 1')], { facets: { letter: [{ value: 'Ə', count: 1 }] } }),
    });
    start('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Menyu: aç' }));
    const menu = screen.getByRole('dialog', { name: 'Menyu' });
    await userEvent.click(within(menu).getByText('Aşıqlar', { selector: 'summary' }));
    await userEvent.click(within(menu).getByRole('link', { name: 'Aşıqların siyahısı' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Göyçə aşıqları' })).toBeTruthy();
    await screen.findAllByRole('article');
    await userEvent.click(screen.getByRole('button', { name: 'Ə (1)' }));
    await vi.waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(1);
    });
  });

  it('header search → results → hit → passport; unknown URL → 404', async () => {
    mockApi({
      ...base,
      '/home': homeData(),
      '/search?q=g%C3%B6y%C3%A7%C9%99': {
        query: 'göyçə',
        type: null,
        total: 1,
        groups: [{ category: 'hava', total: 1, items: [{ kind: 'hava', slug: 'goyce-gulu', title: 'Göyçə gülü', subtitle: null, isSample: true }] }],
      },
      '/havas/goyce-gulu': havaDetail('goyce-gulu', 'Göyçə gülü'),
    });
    const { unmount } = start('/');
    const box = (await screen.findAllByRole('search'))[0] as HTMLElement;
    await userEvent.type(within(box).getByLabelText('Axtarış'), 'göyçə{Enter}');
    await screen.findByText('1 nəticə · «göyçə»');
    const results = screen.getByRole('region', { name: /Hava/ });
    const hit = within(results).getByRole('link');
    expect(hit.textContent).toBe('Göyçə gülü');
    expect(hit.querySelector('mark')?.textContent).toBe('Göyçə');
    await userEvent.click(hit);
    expect(await screen.findByRole('heading', { level: 1, name: 'Göyçə gülü' })).toBeTruthy();
    unmount();
    start('/bele-sehife-yoxdur');
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('404 Bu səhifə tapılmadı');
  });
});
