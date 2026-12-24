import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AshiqCard, HavaCard, Home } from '../api/types';
import { AshiqCard as AshiqCardView } from '../features/ashiqs/AshiqCard';
import { mockApi } from '../test/mockApi';
import { renderWithApp } from '../test/render';
import { HomePage } from './HomePage';

const editorial = { sourceStatus: 'checking', rights: 'open', isSample: true, updatedAt: '2026-12-21T00:00:00Z' } as const;

function hava(slug: string, name: string, extra: Partial<HavaCard> = {}): HavaCard {
  return { ...editorial, id: `hava-${slug}`, slug, name, group: 'Qrup I', features: ['audio', 'notation'], durationSec: null, tuning: null, poemForm: null, region: null, ashiqs: [], ...extra };
}

const ashiq: AshiqCard = {
  ...editorial,
  id: 'ashiq-1',
  slug: 'numune-asiq-1',
  displayName: 'Nümunə aşıq 1',
  name: 'Ə.',
  role: 'ustad',
  period: null,
  genres: ['qosma'],
  glyph: 'Ə',
  places: [
    { slug: 'kend-a', name: 'Kənd A', level: 'kend' },
    { slug: 'goyce', name: 'Göyçə', level: 'mahal' },
  ],
};

const week = hava('goyce-gulu', 'Göyçə gülü', { durationSec: 185 });

function home(extra: Partial<Home> = {}): Home {
  return {
    ashiqs: [ashiq, { ...ashiq, id: 'ashiq-2', slug: 'numune-asiq-2', displayName: 'Nümunə aşıq 2', isSample: false, sourceStatus: 'confirmed', period: 'XIX əsr' }],
    havas: [week, hava('a', 'Hava A'), hava('b', 'Hava B'), hava('c', 'Hava C'), hava('d', 'Hava D'), hava('e', 'Hava E')],
    havaOfWeek: week,
    publications: [],
    media: [],
    news: [],
    counts: { ashiqs: 9, havas: 12, publications: 8, poems: 16, media: 12, lessons: 6 },
    ...extra,
  };
}

const card = (name: string) => {
  const el = screen.getByRole('link', { name }).closest('article');
  if (!el) throw new Error(`no card for ${name}`);
  return el;
};

describe('HomePage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks where to begin: counts, three doors, the hava of the week', () => {
    renderWithApp(<HomePage />, { data: { home: home() } });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Hər havanın bir hekayəsi var');
    expect(screen.getByText('Göyçə aşıqlarının iki əsrlik yaddaşı: 9 aşıq, 12 hava, 16 şeir. Hardan başlayaq?')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Dinləmək/ }).getAttribute('href')).toBe('/havalar');
    expect(screen.getByRole('link', { name: /Oxumaq/ }).getAttribute('href')).toBe('/seirler');
    expect(screen.getByRole('link', { name: /Öyrənmək/ }).getAttribute('href')).toBe('/tedris');
    expect(screen.getByRole('link', { name: 'Dinlə: Göyçə gülü' }).getAttribute('href')).toBe('/hava/goyce-gulu');
  });

  it('names no counts it does not have', () => {
    renderWithApp(<HomePage />, { data: { home: home({ counts: { havas: 1 } }) } });
    expect(screen.getByText(/yaddaşı: 1 hava\. Hardan/)).toBeTruthy();
  });

  it('a card has two tags, the source status, «Nümunə» only for samples', () => {
    renderWithApp(<><AshiqCardView ashiq={ashiq} tone="teal" /><AshiqCardView ashiq={{ ...ashiq, slug: 'numune-asiq-2', displayName: 'Nümunə aşıq 2', isSample: false, sourceStatus: 'confirmed', period: 'XIX əsr' }} tone="teal" /></>);
    expect(within(card('Nümunə aşıq 1')).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Dövr məlum deyil', // null period is shown as unknown, not invented
      'Kənd A, Göyçə',
      'Mənbə yoxlanılır',
      'Nümunə',
    ]);
    expect(within(card('Nümunə aşıq 2')).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['XIX əsr', 'Kənd A, Göyçə', 'Təsdiqlənib']);
  });

  it('shows four of the chosen havas, and leaves empty blocks out', () => {
    const { unmount } = renderWithApp(<HomePage />, { data: { home: home() } });
    const tunes = screen.getByRole('region', { name: 'Bu gün hansı havanı dinləmək istəyirsiniz?' });
    expect(within(tunes).getAllByRole('listitem')).toHaveLength(4);
    unmount();
    renderWithApp(<HomePage />, { data: { home: home({ havas: [], havaOfWeek: null }) } });
    expect(screen.queryByRole('region', { name: /hansı havanı/ })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Günün misrası' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Portalda yeniliklər' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Hava kataloqu' }).getAttribute('href')).toBe('/havalar');
  });

  it('goes from one verse to the next', async () => {
    const verses = [
      { lines: ['Birinci misra', 'ikinci misra'], slug: 'bir', title: 'Bir', author: { displayName: 'Nümunə aşıq 1' } },
      { lines: ['Üçüncü misra', 'dördüncü misra'], slug: 'iki', title: 'İki', author: null },
    ];
    renderWithApp(<HomePage />, { data: { home: home({ verses }) } });
    const block = screen.getByRole('region', { name: 'Günün misrası' });
    expect(within(block).getByRole('link').textContent).toBe('Nümunə aşıq 1 — şeirin tam mətni →');
    await userEvent.click(within(block).getByRole('button', { name: /Başqa misra/ }));
    expect(block.textContent).toContain('«Üçüncü misradördüncü misra»');
    expect(within(block).getByRole('link').getAttribute('href')).toBe('/seir/iki');
  });

  it('quick words come from real data; typing brings the answers', async () => {
    mockApi({ '/search?q=da%C4%9F': { query: 'dağ', type: null, total: 3, groups: [
      { category: 'sheir', total: 1, items: [{ kind: 'poem', slug: 'daglar', title: 'Dağlar', subtitle: 'Qoşma', isSample: false }] },
      { category: 'mekan', total: 1, items: [{ kind: 'place', slug: 'dag-kendi', title: 'Dağ kəndi', subtitle: null, isSample: false }] },
    ] } });
    renderWithApp(<HomePage />, { data: { home: home() } });
    const form = screen.getByRole('search');
    expect(within(form).getByRole('link', { name: 'Göyçə gülü' }).getAttribute('href')).toBe('/axtaris?q=G%C3%B6y%C3%A7%C9%99+g%C3%BCl%C3%BC');
    await userEvent.type(within(form).getByRole('searchbox'), 'dağ');
    expect(await within(form).findByRole('link', { name: 'Bütün nəticələr (3) →' })).toBeTruthy();
    // By text: the marked part splits the name in jsdom.
    expect(within(form).getAllByRole('link').slice(0, 2).map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Dağlar', '/seir/daglar'], ['Dağ kəndi', '/yer/dag-kendi']]);
  });

  it('shows an error with retry when /home fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ error: { code: 'internal', message: 'x' } }), { status: 500 }))),
    );
    renderWithApp(<HomePage />);
    expect((await screen.findByRole('alert')).textContent).toContain('Ana səhifənin məlumatları yüklənmədi.');
    expect(screen.getByRole('button', { name: 'Yenidən cəhd et' })).toBeTruthy();
  });
});
