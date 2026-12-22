import { describe, expect, it } from 'vitest';
import { applyMenu } from './applyMenu';
import { buildNav } from './navModel';

const nav = buildNav(undefined, 'az');

describe('applyMenu', () => {
  it('changes nothing without a document or with a broken one', () => {
    expect(applyMenu(nav, undefined, 'az')).toBe(nav);
    expect(applyMenu(nav, { sections: 'x' }, 'az')).toBe(nav);
  });

  it('orders, hides, renames and edits mega menus; keeps unlisted sections', () => {
    const out = applyMenu(
      nav,
      {
        sections: [
          { id: 'news', label: { az: 'Xəbərlər', en: 'News' } },
          { id: 'ashiqs', hide: ['/ashiqlar/ustad-sagird'], add: [{ label: { az: 'Ələsgər' }, to: '/ashiq/asiq-elesger' }] },
          { id: 'goyce', hidden: true },
          { id: 'festival', label: { az: 'Festival' }, to: 'https://festival.example.az' },
          { id: 'broken' },
        ],
      },
      'en',
    );
    const ids = out.map((s) => s.id);
    expect(ids.slice(0, 3)).toEqual(['news', 'ashiqs', 'festival']);
    expect(ids).not.toContain('goyce');
    expect(ids).not.toContain('broken');
    expect(ids).toContain('havas'); // not listed: keeps its place after the listed ones
    expect(out[0]?.text).toBe('News');
    const ashiqs = out[1];
    expect(ashiqs?.links.some((l) => l.to === '/ashiqlar/ustad-sagird')).toBe(false);
    expect(ashiqs?.links.at(-1)).toEqual({ to: '/ashiq/asiq-elesger', label: { text: 'Ələsgər' } });
    expect(out[2]?.text).toBe('Festival'); // en missing → az
  });
});
