import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ashiqCard, page } from '../test/fixtures';
import { mockApi } from '../test/mockApi';
import { renderWithApp, sampleMeta } from '../test/render';
import { AshiqsPage } from './AshiqsPage';

const list = page([ashiqCard('numune-asiq-8', 'Nümunə aşıq 8', { period: 'Müasir' }), ashiqCard('numune-asiq-1', 'Nümunə aşıq 1')], {
  total: 2,
  facets: {
    role: [{ value: 'ustad', count: 2 }],
    period: [
      { value: 'Müasir', count: 1 },
      { value: 'XIX əsr', count: 1 },
    ],
    letter: [
      { value: 'B', count: 1 },
      { value: 'Ə', count: 1 },
    ],
  },
  nextCursor: 'c1',
});

const meta = { alphabet: ['A', 'B', 'Ə'], periods: ['XIX əsr', 'Müasir'] };

describe('AshiqsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders the list in API order with facets, alphabet and "show more"', async () => {
    const calls = mockApi({
      '/ashiqs?limit=24': list,
      '/ashiqs?limit=24&cursor=c1': page([ashiqCard('numune-asiq-3', 'Nümunə aşıq 3')]),
      '/places': page([]),
    });
    renderWithApp(<AshiqsPage />, { route: '/ashiqlar', meta: { ...sampleMeta, ...meta } });
    const titles = async () => (await screen.findAllByRole('article')).map((a) => within(a).getByRole('heading').textContent);
    expect(await titles()).toEqual(['Nümunə aşıq 8', 'Nümunə aşıq 1']);
    expect(screen.getByText(/Cəmi: 2/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'A (0)' }).hasAttribute('disabled')).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Daha çox göstər' }));
    await waitFor(async () => {
      expect(await titles()).toEqual(['Nümunə aşıq 8', 'Nümunə aşıq 1', 'Nümunə aşıq 3']);
    });
    expect(calls).toContain('/ashiqs?limit=24&cursor=c1');
  });

  it('puts a facet into the URL and the API query', async () => {
    const calls = mockApi({ '/ashiqs?limit=24': list, '/ashiqs?role=ustad&limit=24': page([ashiqCard('numune-asiq-1', 'Nümunə aşıq 1')]), '/places': page([]) });
    renderWithApp(<AshiqsPage />, { route: '/ashiqlar' });
    // The full list of filters is a drawer.
    await screen.findByRole('link', { name: 'Nümunə aşıq 1' });
    await userEvent.click(screen.getByRole('button', { name: 'Filtrlər' }));
    const roles = await screen.findByRole('group', { name: 'Rol' });
    await userEvent.click(within(roles).getByRole('button', { name: /Ustad/ }));
    await waitFor(() => {
      expect(screen.getByTestId('location').textContent).toBe('/ashiqlar?role=ustad');
    });
    expect(calls).toContain('/ashiqs?role=ustad&limit=24');
    expect(within(roles).getByRole('button', { name: /Ustad/ }).getAttribute('aria-pressed')).toBe('true');
  });

  it('groups by period with view=period, in /meta order', async () => {
    mockApi({ '/ashiqs?limit=24': list, '/places': page([]) });
    renderWithApp(<AshiqsPage />, { route: '/ashiqlar?view=period', meta: { ...sampleMeta, ...meta } });
    await screen.findByRole('heading', { level: 2, name: 'XIX əsr' });
    const groups = screen.getAllByRole('heading', { level: 2 }).filter((h) => !['Filtrlər', 'Nəticələr'].includes(h.textContent));
    expect(groups.map((h) => h.textContent)).toEqual(['XIX əsr', 'Müasir']);
  });

  it('shows the empty state with a reset', async () => {
    mockApi({ '/ashiqs?letter=A&limit=24': page([]), '/places': page([]) });
    renderWithApp(<AshiqsPage />, { route: '/ashiqlar?letter=A' });
    expect((await screen.findByText('Bu filtrlərlə heç nə tapılmadı.')).closest('[role=status]')).toBeTruthy();
    await userEvent.click(screen.getAllByRole('button', { name: 'Filtrləri sıfırla' })[0] as HTMLElement);
    expect(screen.getByTestId('location').textContent).toBe('/ashiqlar');
  });

  it('shows an API error with retry', async () => {
    mockApi({ '/ashiqs': { status: 500 }, '/places': page([]) });
    renderWithApp(<AshiqsPage />, { route: '/ashiqlar' });
    expect((await screen.findByRole('alert')).textContent).toContain('Siyahı yüklənmədi.');
  });
});
