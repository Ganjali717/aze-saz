import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SearchResult } from '../api/types';
import { hitPath } from '../features/search/hitPath';
import { mockApi } from '../test/mockApi';
import { renderWithApp } from '../test/render';
import { SearchPage } from './SearchPage';

const all: SearchResult = {
  query: 'qosma',
  type: null,
  total: 8,
  groups: [
    { category: 'ashiq', total: 0, items: [] },
    { category: 'hava', total: 1, items: [{ kind: 'hava', slug: 'goyce-gulu', title: 'Göyçə gülü', subtitle: 'Qrup I', isSample: true }] },
    { category: 'sheir', total: 6, items: [{ kind: 'poem', slug: 'qosma-1', title: 'Qoşma — nümunə mətn 1', subtitle: null, isSample: true }] },
    { category: 'media', total: 1, items: [{ kind: 'media', slug: 'm1', title: 'Konsert', subtitle: null, isSample: false }] },
  ],
};

describe('SearchPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('groups hits, marks the folded match and links each hit', async () => {
    mockApi({ '/search?q=qosma': all });
    renderWithApp(<SearchPage />, { route: '/axtaris?q=qosma' });
    const poems = await screen.findByRole('region', { name: /Şeir/ });
    const link = within(poems).getByRole('link', { name: /Qoşma/ });
    expect(link.getAttribute('href')).toBe('/seir/qosma-1');
    expect(link.querySelector('mark')?.textContent).toBe('Qoşma');
    expect(within(poems).getByRole('link', { name: 'Hamısına bax (6) →' }).getAttribute('href')).toBe('/axtaris?q=qosma&type=sheir');
    // media is shown in «Hamısı» but cannot be a filter (API enum)
    expect(screen.getByRole('region', { name: /Media/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Media/ })).toBeNull();
  });

  it('shows per-category counts and disables empty categories', async () => {
    mockApi({ '/search?q=qosma': all });
    renderWithApp(<SearchPage />, { route: '/axtaris?q=qosma' });
    const chips = await screen.findByRole('group', { name: 'Kateqoriya' });
    await within(chips).findByRole('button', { name: /Şeir\s*6/ });
    expect(within(chips).getByRole('button', { name: /Aşıq\s*0/ }).hasAttribute('disabled')).toBe(true);
  });

  it('filters by category through the URL', async () => {
    const calls = mockApi({
      '/search?q=qosma': all,
      '/search?q=qosma&type=sheir': { ...all, type: 'sheir', total: 6, groups: [all.groups[2]] },
    });
    renderWithApp(<SearchPage />, { route: '/axtaris?q=qosma' });
    const chips = await screen.findByRole('group', { name: 'Kateqoriya' });
    await userEvent.click(await within(chips).findByRole('button', { name: /Şeir/ }));
    expect(screen.getByTestId('location').textContent).toBe('/axtaris?q=qosma&type=sheir');
    expect(calls).toContain('/search?q=qosma&type=sheir');
  });

  it('asks for 2+ letters, says when nothing is found, and handles 429', async () => {
    mockApi({});
    const a = renderWithApp(<SearchPage />, { route: '/axtaris?q=a' });
    expect(screen.getByText('Axtarış üçün ən azı 2 hərf yazın.')).toBeTruthy();
    a.unmount();
    mockApi({ '/search?q=yoxdur': { ...all, total: 0, groups: [{ category: 'ashiq', total: 0, items: [] }] } });
    const b = renderWithApp(<SearchPage />, { route: '/axtaris?q=yoxdur' });
    expect(await screen.findByText('«yoxdur» üzrə heç nə tapılmadı.')).toBeTruthy();
    b.unmount();
    mockApi({ '/search?q=qosma': { status: 429 } });
    renderWithApp(<SearchPage />, { route: '/axtaris?q=qosma' });
    expect((await screen.findByRole('alert')).textContent).toContain('Çox sayda sorğu');
  });

  it('is not indexed', async () => {
    mockApi({ '/search?q=qosma': all });
    renderWithApp(<SearchPage />, { route: '/axtaris?q=qosma' });
    await screen.findAllByRole('region');
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
  });
});

describe('hitPath', () => {
  it.each([
    ['ashiq', 'numune-asiq-1', '/ashiq/numune-asiq-1'],
    ['poem', 'p', '/seir/p'],
    ['publication', 'p', '/kitabxana/p'],
    ['place', 'kend-a', '/yer/kend-a'],
    ['page', 'elmi-redaksiya', '/haqqinda/redaksiya'],
    ['page', 'goyce-medeni-muhit', '/goyce/muhit'],
  ])('%s %s → %s', (kind, slug, path) => {
    expect(hitPath(kind, slug)).toBe(path);
  });
});
