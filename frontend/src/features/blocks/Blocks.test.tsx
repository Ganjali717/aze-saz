import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { News } from '../../api/types';
import { renderWithApp } from '../../test/render';
import { Blocks } from './Blocks';
import { Built } from './Built';
import type { PageView } from './types';

const az = (s: string) => ({ az: s });
const news: News = { id: 'n1', slug: 'xeber', title: 'Yeni kitab', lead: 'Çap olundu', category: 'nesr', date: null, body: '', sourceStatus: 'confirmed', rights: 'open', isSample: false, updatedAt: '2026-12-21T00:00:00Z' } as unknown as News;

const page: PageView = {
  blocks: [
    { id: 'a', type: 'hero', heading: az('Sazın *yaddaşı*'), text: az('Giriş'), buttons: [{ label: az('Havalar'), to: '/havalar' }] },
    { id: 'b', type: 'text', heading: az('Mətn'), rich: { az: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Birinci abzas' }] }] } } },
    { id: 'c', type: 'quote', text: az('Söz hikmətdir'), author: az('Ustad') },
    { id: 'd', type: 'news', heading: az('Yeniliklər'), limit: 3 },
    { id: 'e', type: 'line', lines: [{ text: 'Birinci misra', poemId: 'p1' }, { text: 'İkinci misra', poemId: 'p1' }, { text: 'Silinmiş şeirdən', poemId: 'p9' }] },
    { id: 'f', type: 'cta', heading: az('Yazın bizə'), buttons: [{ label: az('Sayt'), to: 'https://example.az/' }] },
    { id: 'g', type: 'gallery', heading: az('Boş qalereya'), media: ['m1'] },
    { id: 'h', type: 'sonradan' as never },
  ],
  data: { d: { items: [news] }, e: { poems: [{ id: 'p1', slug: 'daglar', title: 'Dağlar', author: { displayName: 'Aşıq A.' } }] } },
};

describe('Blocks', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('draws each block from its data and leaves out what has none', () => {
    renderWithApp(<Blocks page={page} own />);
    expect(screen.getByRole('heading', { level: 1 }).innerHTML).toBe('Sazın <em>yaddaşı</em>');
    expect(screen.getByText('Birinci abzas')).toBeTruthy();
    expect(screen.getByText('«Söz hikmətdir»')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Yeni kitab' }).getAttribute('href')).toBe('/xeberler/xeber');
    expect(screen.getByRole('link', { name: 'Sayt ↗' }).getAttribute('rel')).toContain('noopener');
    // The gallery's media are gone: no empty heading stays.
    expect(screen.queryByText('Boş qalereya')).toBeNull();
  });

  it('the line of the day leads to its poem and goes on by a button', () => {
    renderWithApp(<Blocks page={page} own />);
    const first = screen.getByRole('region', { name: 'Günün misrası' }).querySelector('blockquote')?.textContent;
    fireEvent.click(screen.getByRole('button', { name: /Başqa misra/ }));
    const second = screen.getByRole('region', { name: 'Günün misrası' }).querySelector('blockquote')?.textContent;
    expect(new Set([first, second])).toEqual(new Set(['«Birinci misra»', '«İkinci misra»']));
    expect(screen.getByRole('link', { name: /şeirin tam mətni/ }).getAttribute('href')).toBe('/seir/daglar');
  });

  it('a page nobody built is the built-in one', () => {
    renderWithApp(<Built name="ashiqs"><p>Öz səhifəsi</p></Built>);
    expect(screen.getByText('Öz səhifəsi')).toBeTruthy();
  });

  it('a built page keeps its own part among the blocks', async () => {
    const m = document.createElement('meta');
    m.name = 'built-pages';
    m.content = 'home ashiqs';
    document.head.append(m);
    vi.stubGlobal('fetch', vi.fn((u: string) => Promise.resolve(u.includes('/site/page')
      ? new Response(JSON.stringify({ blocks: [{ id: 'x', type: 'quote', text: az('Yuxarıda') }, { id: 'main', type: 'main' }], data: {} }), { headers: { 'Content-Type': 'application/json' } })
      : new Response('{}', { status: 503 }))));
    renderWithApp(<Built name="ashiqs"><p>Öz səhifəsi</p></Built>);
    const quote = await screen.findByText('«Yuxarıda»');
    expect(quote.compareDocumentPosition(screen.getByText('Öz səhifəsi')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    m.remove();
  });
});
