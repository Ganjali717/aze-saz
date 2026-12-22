import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AshiqCard, HavaCard, Home } from '../api/types';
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

  it('has the TZ v2 hero texts', () => {
    renderWithApp(<HomePage />, { data: { home: home() } });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Göyçə aşıq mühiti irsini kəşf edin');
    expect(screen.getByText('Sazın yaddaşı · Sözün hikməti')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Aşıqları kəşf et →' }).getAttribute('href')).toBe('/ashiqlar');
  });

  it('follows the card standard: two tags, source status, «Nümunə» only for samples', () => {
    renderWithApp(<HomePage />, { data: { home: home() } });
    const sample = within(card('Nümunə aşıq 1'));
    expect(sample.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Dövr məlum deyil', // null period is shown as unknown, not invented
      'Kənd A, Göyçə',
      'Mənbə yoxlanılır',
      'Nümunə',
    ]);
    const real = within(card('Nümunə aşıq 2'));
    expect(real.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['XIX əsr', 'Kənd A, Göyçə', 'Təsdiqlənib']);
  });

  it('shows the hava of the week panel and all 6 home havas', () => {
    renderWithApp(<HomePage />, { data: { home: home() } });
    const how = screen.getByRole('region', { name: 'Göyçə gülü' });
    expect(within(how).getByText('Həftənin havası')).toBeTruthy();
    expect(within(how).getByText('3:05')).toBeTruthy();
    expect(within(how).getByRole('button', { name: 'Dinlə' }).hasAttribute('disabled')).toBe(true);
    expect(within(how).getByRole('link', { name: 'Hava pasportu →' }).getAttribute('href')).toBe('/hava/goyce-gulu');
    const section = screen.getByRole('region', { name: 'Havalar' });
    const titles = within(section).getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(titles).toEqual(['Göyçə gülü', 'Hava A', 'Hava B', 'Hava C', 'Hava D', 'Hava E']);
  });

  it('hides the panel when the editors chose no hava of the week', () => {
    renderWithApp(<HomePage />, { data: { home: home({ havaOfWeek: null }) } });
    expect(screen.queryByText('Həftənin havası')).toBeNull();
    expect(screen.getByRole('region', { name: 'Havalar' })).toBeTruthy();
  });

  it('hides empty editors\' blocks instead of failing', () => {
    renderWithApp(<HomePage />, { data: { home: home({ ashiqs: [], havas: [], havaOfWeek: null }) } });
    expect(screen.queryByRole('region', { name: 'Seçilmiş aşıqlar' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Havalar' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Bilik və mənbə' })).toBeNull();
    expect(screen.getByRole('region', { name: 'İrsin qatları' })).toBeTruthy();
  });

  it('shows section counts from /home', () => {
    renderWithApp(<HomePage />, { data: { home: home() } });
    const quick = screen.getByRole('region', { name: 'İrsin qatları' });
    expect(within(quick).getByRole('link', { name: /Aşıqlar/ }).textContent).toContain('9 profil');
    expect(within(quick).getByRole('link', { name: /Şeirlər/ }).textContent).toContain('16 mətn');
  });

  it('builds quick-search chips from real data only', () => {
    renderWithApp(<HomePage />, { data: { home: home() } });
    const quick = screen.getByText('Tez axtarış:').parentElement;
    if (!quick) throw new Error('no quick search');
    const chip = within(quick).getByRole('link', { name: 'Göyçə gülü' });
    expect(chip.getAttribute('href')).toBe('/axtaris?q=G%C3%B6y%C3%A7%C9%99+g%C3%BCl%C3%BC');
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
