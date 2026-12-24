// M2.5 section pages: every list renders a fixture, an empty state and an
// API error; every detail renders, and answers 404 for an unknown slug.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ArchiveDetail, Lesson, MediaDetail, NewsDetail, Page, PlaceDetail, Place, PublicationDetail } from '../api/types';
import { editorial, havaCard, page } from '../test/fixtures';
import { mockApi } from '../test/mockApi';
import { renderWithApp } from '../test/render';
import { AboutPage } from './AboutPage';
import { ArchiveItemPage } from './ArchiveItemPage';
import { ArchivePage } from './ArchivePage';
import { GoycePage } from './GoycePage';
import { LessonPage } from './LessonPage';
import { LessonsPage } from './LessonsPage';
import { LibraryPage } from './LibraryPage';
import { MediaListPage } from './MediaListPage';
import { MediaPage } from './MediaPage';
import { NewsItemPage } from './NewsItemPage';
import { NewsListPage } from './NewsListPage';
import { PlacePage } from './PlacePage';
import { PublicationPage } from './PublicationPage';

const pub: PublicationDetail = { ...editorial, id: 'p1', slug: 'p1', title: 'Monoqrafiya A', type: 'monoqrafiya', authors: ['Müəllif A.'], year: null, field: 'Folklorşünaslıq', abstract: null, meta: {}, about: [], sources: [] };
const media: MediaDetail = { ...editorial, id: 'm1', slug: 'm1', title: 'Konsert A', type: 'konsert', kind: 'video', durationSec: 95, recordedAt: null, transcript: null, ashiqs: [{ slug: 'numune-asiq-1', displayName: 'Nümunə aşıq 1', glyph: 'Ə', sourceStatus: 'checking', isSample: true }], havas: [] };
const arch: ArchiveDetail = { ...editorial, id: 'a1', slug: 'a1', title: 'Əlyazma A', type: 'elyazmalar', glyph: '✎', description: null, date: null, prev: null, next: { slug: 'a2', title: 'Əlyazma B' } };
const lesson: Lesson = { ...editorial, id: 'l1', slug: 'l1', title: 'Dərs A', category: 'sazin-esaslari', level: null, steps: ['Birinci', 'İkinci'] };
const news: NewsDetail = { ...editorial, id: 'n1', slug: 'n1', title: 'Xəbər A', category: 'konsertler', date: '2026-12-01', lead: 'Qısa məzmun.', body: null, prev: null, next: null, other: [] };

const lists: [string, ReactElement, string, unknown, string][] = [
  ['LibraryPage', <LibraryPage key="l" />, '/publications?limit=24', pub, 'Monoqrafiya A'],
  ['MediaListPage', <MediaListPage key="m" />, '/media?limit=24', media, 'Konsert A'],
  ['ArchivePage', <ArchivePage key="a" />, '/archive?limit=24', arch, 'Əlyazma A'],
  ['LessonsPage', <LessonsPage key="le" />, '/lessons?limit=24', lesson, 'Dərs A'],
  ['NewsListPage', <NewsListPage key="n" />, '/news?limit=24', news, 'Xəbər A'],
];

describe.each(lists)('%s', (_name, ui, api, item, title) => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('renders items with the card standard', async () => {
    mockApi({ [api]: page([item]) });
    renderWithApp(ui);
    const card = (await screen.findByRole('link', { name: title })).closest<HTMLElement>('article, .book-row');
    if (!card) throw new Error('no card');
    expect(within(card).getByRole('heading').textContent).toBe(title);
    expect(within(card).getByText('Mənbə yoxlanılır')).toBeTruthy();
    expect(within(card).getByText('Nümunə')).toBeTruthy();
  });
  it('shows the empty state', async () => {
    mockApi({ [api]: page([]) });
    renderWithApp(ui);
    expect(await screen.findByText('Bu filtrlərlə heç nə tapılmadı.')).toBeTruthy();
  });
  it('shows an API error', async () => {
    mockApi({ [api]: { status: 500 } });
    renderWithApp(ui);
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});

const details: [string, string, ReactElement, string, unknown, string][] = [
  ['PublicationPage', '/kitabxana/:slug', <PublicationPage key="p" />, '/publications/p1', pub, 'Xülasə elmi redaksiya tərəfindən hazırlanır.'],
  ['MediaPage', '/media/:slug', <MediaPage key="m" />, '/media/m1', media, '1:35'],
  ['ArchiveItemPage', '/arxiv/:slug', <ArchiveItemPage key="a" />, '/archive/a1', arch, 'Əlyazma B →'],
  ['LessonPage', '/tedris/:slug', <LessonPage key="l" />, '/lessons/l1', lesson, 'İkinci'],
  ['NewsItemPage', '/xeberler/:slug', <NewsItemPage key="n" />, '/news/n1', news, 'Qısa məzmun.'],
];

describe.each(details)('%s', (_name, route, element, api, data, expected) => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const ui = (
    <Routes>
      <Route path={route} element={element} />
    </Routes>
  );
  const url = route.replace(':slug', api.split('/').pop() ?? '');
  it('renders the record', async () => {
    mockApi({ [api]: data });
    renderWithApp(ui, { route: url });
    expect(await screen.findByText(expected)).toBeTruthy();
  });
  it('shows 404 for an unknown slug', async () => {
    mockApi({});
    renderWithApp(ui, { route: url });
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('404 Bu səhifə tapılmadı');
  });
});

const place = (slug: string, name: string, level: Place['level'], parentId: string | null): Place => ({
  ...editorial,
  id: `place-${slug}`,
  slug,
  name,
  historicalName: null,
  modernName: null,
  level,
  parentId,
  mapX: null,
  mapY: null,
  altNames: [],
  lat: null,
  lon: null,
  chain: [],
});

// jsdom has no WebGL: the ground of the map is left out, its villages are not.
vi.mock('../features/goyce/view', () => ({
  openMap: () => Promise.resolve({ project: () => ({ x: 0, y: 0 }), zoom: vi.fn(), show: vi.fn(), recolour: vi.fn(), close: vi.fn() }),
}));

describe('GoycePage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const ui = (
    <Routes>
      <Route path="/goyce" element={<GoycePage />} />
      <Route path="/goyce/:section" element={<GoycePage />} />
    </Routes>
  );

  it('lists every rayon with its villages, names and ashiq counts', async () => {
    mockApi({
      '/places': page([
        place('goyce', 'Göyçə', 'mahal', null),
        place('rayon-a', 'Rayon A', 'rayon', 'place-goyce'),
        { ...place('kend-a', 'Kənd A', 'kend', 'place-rayon-a'), historicalName: 'Köhnə A', modernName: 'Yeni A' },
        place('kend-x', 'Kənd X', 'kend', 'place-goyce'),
      ]),
      '/ashiqs': page([], { facets: { place: [{ value: 'kend-a', count: 3 }, { value: 'rayon-a', count: 3 }] } }),
    });
    renderWithApp(ui, { route: '/goyce/rayonlar' });
    const rayon = await screen.findByRole('region', { name: /^Rayon A/ });
    const kend = within(rayon).getByRole('link', { name: 'Kənd A' }).closest('li') as HTMLElement;
    expect(kend.textContent).toContain('Köhnə A');
    expect(kend.textContent).toContain('Müasir adı: Yeni A');
    expect(await within(kend).findByText('3 aşıq')).toBeTruthy();
    // A village without a known rayon is listed apart.
    const loose = screen.getByRole('region', { name: 'Rayonu dəqiqləşdirilməmiş kəndlər' });
    expect(within(loose).getByRole('link', { name: 'Kənd X' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Göyçənin rayonları' }).getAttribute('aria-current')).toBe('page');
  });

  it('shows sourced facts with footnotes and the village lists of the general page', async () => {
    const p: Page = {
      ...editorial, id: 'pg', slug: 'goyce-umumi-melumat', section: 'goyce', title: 'Göyçə haqqında ümumi məlumat', order: 1, lead: null, body: null,
      facts: [
        { topic: 'tərif', text: 'Fakt bir.', sources: ['https://az.wikipedia.org/wiki/G%C3%B6y%C3%A7%C9%99'] },
        { topic: 'tərif', text: 'Fakt iki.', sources: ['https://az.wikipedia.org/wiki/G%C3%B6y%C3%A7%C9%99', 'https://example.org/x'] },
      ],
      lists: [{ key: 'chopin-1829-1832', title: '', items: ['Kənd 1', 'Kənd 2'], source: 'İ. Şopen' }],
    };
    mockApi({ '/pages/goyce-umumi-melumat': p });
    renderWithApp(ui, { route: '/goyce' });
    expect(await screen.findByRole('heading', { name: 'tərif' })).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Mənbə 1' })).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Mənbə 2' }).getAttribute('href')).toBe('#goyce-umumi-melumat-fn-2');
    expect(screen.getByRole('link', { name: 'az.wikipedia.org/wiki/Göyçə' }).getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByText('İ. Şopenin kameral siyahıyaalınmasında kəndlər (1829–1832)').closest('details')).toBeTruthy();
  });

  it('shows the Göyçə havas with tuning, verse form and the ashiq', async () => {
    mockApi({
      '/pages/goyce-medeni-muhit': { ...editorial, id: 'm', slug: 'goyce-medeni-muhit', section: 'goyce', title: 'Mədəni mühit', order: 2, lead: null, body: null, facts: [], lists: [] },
      '/havas': page([havaCard('bahari', 'Bahari', { tuning: 'Şah pərdə', poemForm: 'gəraylı', isDraft: true, ashiqs: [{ slug: 'imran', displayName: 'Aşıq İmran', glyph: 'İ', sourceStatus: 'checking', isSample: false, relation: 'created', relationStatus: 'checking' }] })]),
    });
    renderWithApp(ui, { route: '/goyce/muhit' });
    const card = (await screen.findByRole('link', { name: 'Bahari' })).closest('article') as HTMLElement;
    expect(card.textContent).toContain('Şah pərdə');
    expect(card.textContent).toContain('gəraylı');
    expect(card.textContent).toContain('Aşıq İmran');
    expect(within(card).getByText('Yoxlanılır')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Hava kataloqu →' }).getAttribute('href')).toBe('/havalar');
  });

  it('captions every picture with author, licence and source', async () => {
    mockApi({
      '/images': page([{ ...editorial, id: 'i', slug: 'x', title: 'Göyçə gölü', file: 'x.jpg', url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/x.jpg', pageUrl: 'https://az.wikipedia.org/wiki/Fayl:x.jpg', author: 'A. Müəllif', licenses: ['CC BY-SA 4.0'], taken: null, subject: 'place:Göyçə gölü' }]),
      '/archive': page([]),
    });
    renderWithApp(ui, { route: '/goyce/fotolar' });
    const img = await screen.findByRole('img', { name: 'Göyçə gölü' });
    expect(img.getAttribute('src')).toMatch(/^https:\/\/upload\.wikimedia\.org\//);
    const caption = img.closest('figure')?.querySelector('figcaption') as HTMLElement;
    expect(caption.textContent).toContain('A. Müəllif · CC BY-SA 4.0 · mənbə');
    expect(within(caption).getByRole('link', { name: 'mənbə' }).getAttribute('href')).toBe('https://az.wikipedia.org/wiki/Fayl:x.jpg');
  });

  it('finds a village by any of its names and shows it on the map', async () => {
    mockApi({
      '/places': page([
        place('goyce', 'Göyçə', 'mahal', null),
        { ...place('kend-a', 'Ağkilsə', 'kend', 'place-goyce'), lat: 40.2, lon: 45.7 },
        { ...place('kend-b', 'Daşkənd', 'kend', 'place-goyce'), modernName: 'Ayrk', lat: 40.1, lon: 45.6 },
        place('kend-c', 'Zod', 'kend', 'place-goyce'),
      ]),
      '/ashiqs': page([], { facets: { place: [{ value: 'kend-a', count: 3 }] } }),
    });
    renderWithApp(ui, { route: '/goyce/xerite' });
    const list = await screen.findByRole('list', { name: 'Kəndlər' });
    // Those with ashiqs first; one without a position is in the list only, and says so.
    await waitFor(() => { expect(within(list).getAllByRole('link').map((a) => a.textContent)).toEqual(['Ağkilsə', 'Daşkənd', 'Zodxəritədə yeri qeyd olunmayıb']); });
    expect(within(screen.getByRole('list', { name: 'Xəritədəki kəndlər' })).queryByText('Zod')).toBeNull();
    // jsdom has no sizes, so no name finds room and all are hidden; map.pw.ts
    // looks at what is seen.
    const onMap = (name: string) => within(screen.getByRole('list', { name: 'Xəritədəki kəndlər' })).getByText(name).closest('button') as HTMLButtonElement;
    const search = screen.getByRole('searchbox', { name: 'Kənd adı…' });
    await userEvent.type(search, 'ayrk');
    expect(within(list).getAllByRole('link').map((a) => a.textContent)).toEqual(['Daşkənd']);
    expect(onMap('Daşkənd').getAttribute('aria-pressed')).toBe('true');
    // A point on the map is chosen even while something is typed.
    fireEvent.click(onMap('Ağkilsə'));
    expect(onMap('Ağkilsə').getAttribute('aria-pressed')).toBe('true');
    await userEvent.type(search, 'yoxdur');
    expect(screen.getByText('Belə kənd tapılmadı.')).toBeTruthy();
  });

  it('shows the general text page by default, or says it is pending', async () => {
    const p: Page = { ...editorial, id: 'pg', slug: 'goyce-umumi-melumat', section: 'goyce', title: 'Göyçə haqqında ümumi məlumat', order: 1, lead: null, body: null, facts: [], lists: [] };
    mockApi({ '/pages/goyce-umumi-melumat': p });
    renderWithApp(ui, { route: '/goyce' });
    expect(await screen.findByText('Məzmun elmi redaksiya tərəfindən mənbələr əsasında hazırlanacaq.')).toBeTruthy();
  });

  it('answers 404 for an unknown sub-section', () => {
    renderWithApp(ui, { route: '/goyce/yoxdur' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('404 Bu səhifə tapılmadı');
  });
});

describe('PlacePage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('lists the ashiqs of a village with its chain', async () => {
    const detail: PlaceDetail = {
      ...place('kend-a', 'Kənd A', 'kend', 'place-goyce'),
      historicalName: 'Kənd A',
      modernName: 'Ayrk',
      altNames: ['Այրք'],
      lat: 40.12639,
      lon: 45.79111,
      chain: [
        { slug: 'kend-a', name: 'Kənd A', level: 'kend' },
        { slug: 'goyce', name: 'Göyçə', level: 'mahal' },
      ],
      children: [],
      ashiqs: Array.from({ length: 11 }, (_, i) => ({ ...editorial, id: `a${String(i + 1)}`, slug: `numune-asiq-${String(i + 1)}`, displayName: `Nümunə aşıq ${String(i + 1)}`, name: 'Nümunə', role: 'ustad', period: 'XIX əsr', genres: [], glyph: 'Ə', places: [{ slug: 'kend-a', name: 'Kənd A', level: 'kend' as const }] })),
      sources: [],
    };
    mockApi({ '/places/kend-a': detail });
    renderWithApp(
      <Routes>
        <Route path="/yer/:slug" element={<PlacePage />} />
      </Routes>,
      { route: '/yer/kend-a' },
    );
    expect((await screen.findByRole('link', { name: 'Nümunə aşıq 1' })).getAttribute('href')).toBe('/ashiq/numune-asiq-1');
    expect(screen.getAllByRole('link', { name: 'Göyçə' }).some((a) => a.getAttribute('href') === '/yer/goyce')).toBe(true);
    // Names, coordinates as text and the closed map (EM M2.8).
    expect(screen.getByText('Kənd A / Ayrk')).toBeTruthy();
    expect(screen.getByText('Այրք')).toBeTruthy();
    expect(screen.getByText('40.12639° N, 45.79111° E')).toBeTruthy();
    // The card of the catalog, nine at first, the others in place.
    expect(screen.getAllByText('XIX əsr · Kənd A')).toHaveLength(9);
    fireEvent.click(screen.getByRole('button', { name: 'Hamısını göstər (11)' }));
    expect(screen.getByRole('link', { name: 'Nümunə aşıq 11' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Siyahıda filtrlə →' }).getAttribute('href')).toBe('/ashiqlar?place=kend-a');
  });
});

describe('AboutPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const ui = (
    <Routes>
      <Route path="/haqqinda/:page" element={<AboutPage />} />
    </Routes>
  );
  it('maps the short URL to the editors\' page slug', async () => {
    const calls = mockApi({ '/pages/elmi-redaksiya': { ...editorial, id: 'x', slug: 'elmi-redaksiya', section: 'haqqinda', title: 'Elmi redaksiya', order: 2, lead: 'Redaksiya heyəti.', body: null, facts: [], lists: [] } });
    renderWithApp(ui, { route: '/haqqinda/redaksiya' });
    expect(await screen.findByText('Redaksiya heyəti.')).toBeTruthy();
    expect(calls).toContain('/pages/elmi-redaksiya');
  });
  it('shows only the counts the server gives', async () => {
    mockApi({ '/home': { ashiqs: [], havas: [], havaOfWeek: null, publications: [], media: [], news: [], counts: { ashiqs: 42, havas: 23, poems: 0 } } });
    renderWithApp(ui, { route: '/haqqinda/missiya' });
    const numbers = await screen.findByRole('region', { name: 'Rəqəmlərlə' });
    expect(within(numbers).getAllByRole('listitem').map((x) => x.textContent)).toEqual(['42 aşıq', '23 hava']);
    expect(screen.getByRole('link', { name: /İstifadə şərtləri/ }).getAttribute('href')).toBe('/haqqinda/huquq');
  });
  it('answers 404 for an unknown page', () => {
    renderWithApp(ui, { route: '/haqqinda/yoxdur' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('404 Bu səhifə tapılmadı');
  });
});
