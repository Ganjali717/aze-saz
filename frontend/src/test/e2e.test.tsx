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

  it('home → featured ashiq → profile → hava passport', async () => {
    mockApi({
      ...base,
      '/home': homeData({ ashiqs: [ashiqCard('asiq-e', 'Aşıq Ə.')] }),
      '/ashiqs/asiq-e': ashiqDetail('asiq-e', 'Aşıq Ə.', { counts: { poems: 0, havas: 1, media: 0, publications: 0, sources: 0, links: 0 } }),
      '/ashiqs/asiq-e/havas': page([linkedHava('goyce-gulu', 'Göyçə gülü', 'attributed')]),
      '/havas/goyce-gulu': havaDetail('goyce-gulu', 'Göyçə gülü'),
    });
    start('/');
    const featured = await screen.findByRole('region', { name: 'Seçilmiş aşıqlar' });
    await userEvent.click(await within(featured).findByRole('link', { name: 'Aşıq Ə.' }));
    expect((await screen.findByRole('heading', { level: 1, name: 'Aşıq Ə.' })).textContent).toBe('Aşıq Ə.');
    await userEvent.click(screen.getByRole('tab', { name: /Havalar/ }));
    await userEvent.click(await screen.findByRole('link', { name: 'Göyçə gülü' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Göyçə gülü' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Pasport' }).getAttribute('aria-selected')).toBe('true');
  });

  // jsdom is 1024 px wide, so the desktop nav is hidden: go via the menu.
  it('mobile menu → ashiq list → filter by letter', async () => {
    mockApi({
      ...base,
      '/home': homeData(),
      '/ashiqs?limit=24': page([ashiqCard('asiq-b', 'Aşıq B.'), ashiqCard('asiq-e', 'Aşıq Ə.')], { facets: { letter: [{ value: 'Ə', count: 1 }] } }),
      '/ashiqs?letter=%C6%8F&limit=24': page([ashiqCard('asiq-e', 'Aşıq Ə.')], { facets: { letter: [{ value: 'Ə', count: 1 }] } }),
    });
    start('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Menyunu aç' }));
    const menu = screen.getByRole('dialog', { name: 'Menyu' });
    await userEvent.click(within(menu).getByText('Aşıqlar', { selector: 'summary' }));
    await userEvent.click(within(menu).getByRole('link', { name: 'Aşıqların siyahısı' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Aşıqlar' })).toBeTruthy();
    await screen.findAllByRole('article');
    await userEvent.click(screen.getByRole('button', { name: 'Ə (1)' }));
    await vi.waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(1);
    });
  });
});
