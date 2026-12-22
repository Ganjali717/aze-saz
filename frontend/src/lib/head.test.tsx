import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { brand } from '../config/brand';
import { AshiqPage } from '../pages/AshiqPage';
import { HavaPage } from '../pages/HavaPage';
import { ashiqDetail, havaDetail } from '../test/fixtures';
import { mockApi } from '../test/mockApi';
import { renderWithApp } from '../test/render';

const ld = () => JSON.parse(document.head.querySelector('script#ld-json')?.textContent ?? 'null') as Record<string, unknown> | null;

describe('SEO head', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sets title, description, canonical, OG and Person JSON-LD on an ashiq', async () => {
    mockApi({ '/ashiqs/numune-asiq-1': ashiqDetail('numune-asiq-1', 'Nümunə aşıq 1', { altNames: ['Ələsgər'] }) });
    renderWithApp(
      <Routes>
        <Route path="/ashiq/:slug" element={<AshiqPage />} />
      </Routes>,
      { route: '/ashiq/numune-asiq-1' },
    );
    await screen.findByRole('heading', { level: 1 });
    expect(document.title).toBe(`Nümunə aşıq 1 — ${brand.name}`);
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(`${brand.siteUrl}/ashiq/numune-asiq-1`);
    expect(document.head.querySelector('meta[property="og:type"]')?.getAttribute('content')).toBe('profile');
    expect(document.head.querySelector('meta[name="description"]')?.getAttribute('content')).toContain('XIX əsr');
    const person = ld();
    expect(person?.['@type']).toBe('Person');
    expect(person?.alternateName).toEqual(['Ələsgər']);
    expect(person).not.toHaveProperty('birthDate'); // unknown stays out
  });

  it('gives a hava MusicComposition JSON-LD with composer only for `created`', async () => {
    mockApi({
      '/havas/h': havaDetail('h', 'Hava H', {
        ashiqs: [
          { slug: 'a', displayName: 'Aşıq A.', glyph: 'A', sourceStatus: 'checking', isSample: true, relation: 'attributed', relationStatus: 'checking' },
          { slug: 'b', displayName: 'Nümunə aşıq 8', glyph: 'B', sourceStatus: 'checking', isSample: true, relation: 'created', relationStatus: 'checking' },
        ],
      }),
    });
    renderWithApp(
      <Routes>
        <Route path="/hava/:slug" element={<HavaPage />} />
      </Routes>,
      { route: '/hava/h' },
    );
    await screen.findByRole('heading', { level: 1 });
    const comp = ld();
    expect(comp?.['@type']).toBe('MusicComposition');
    expect((comp?.composer as { name: string }[]).map((c) => c.name)).toEqual(['Nümunə aşıq 8']);
  });
});
