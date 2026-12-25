import { describe, expect, it } from 'vitest';
import { sampleMeta } from '../../test/render';
import { buildNav, sectionFor } from './navModel';

describe('buildNav', () => {
  const nav = buildNav(sampleMeta, 'az');

  it('has the 9 sections of TZ v2 in order', () => {
    expect(nav.map((s) => s.id)).toEqual([
      'ashiqs',
      'havas',
      'poems',
      'library',
      'archive',
      'goyce',
      'lessons',
      'news',
      'about',
    ]);
  });

  it('keeps «Kəndlər və coğrafiya» out of Aşıqlar and adds «Aşıq alətləri»', () => {
    const ashiqs = nav.find((s) => s.id === 'ashiqs');
    const keys = ashiqs?.links.map((l) => ('key' in l.label ? l.label.key : l.label.text));
    expect(keys).toContain('nav.ashiqs.tools');
    expect(ashiqs?.links.filter((l) => l.group === 'nav.ashiqs.instruments').map((l) => l.to)).toEqual(['/ashiq-aletleri', '/ashiq-geyimi']);
    expect(ashiqs?.links.some((l) => l.to.startsWith('/goyce'))).toBe(false);
  });

  it('lists Göyçə sub-sections in TZ order, the map among them', () => {
    const goyce = nav.find((s) => s.id === 'goyce');
    expect(goyce?.links.map((l) => l.to)).toEqual([
      '/goyce/umumi',
      '/goyce/rayonlar',
      '/goyce/muhit',
      '/goyce/meclisler',
      '/goyce/xerite',
      '/goyce/fotolar',
    ]);
  });

  it('builds taxonomy menus from /meta, «Digər» included', () => {
    const poems = nav.find((s) => s.id === 'poems');
    expect(poems?.links.map((l) => l.to)).toEqual(['/seirler?genre=qosma', '/seirler?genre=diger', '/seirler?view=topic']);
  });

  it('uses the label in the current language with Azerbaijani fallback', () => {
    const en = buildNav(sampleMeta, 'en').find((s) => s.id === 'poems');
    expect(en?.links.map((l) => ('text' in l.label ? l.label.text : null))).toEqual(['Qoşma', 'Other', null]);
  });

  it('works before /meta has loaded', () => {
    const bare = buildNav(undefined, 'az');
    expect(bare).toHaveLength(9);
    expect(bare.find((s) => s.id === 'library')?.links.map((l) => l.to)).toEqual(['/kitabxana', '/kitabxana?group=kitablar', '/kitabxana?group=meqaleler']);
    expect(bare.find((s) => s.id === 'news')?.links).toEqual([]);
  });
});

describe('sectionFor', () => {
  const nav = buildNav(sampleMeta, 'az');
  it.each([
    ['/', null],
    ['/ashiqlar', 'ashiqs'],
    ['/ashiq/alesger', 'ashiqs'],
    ['/ashiq-aletleri/saz', 'ashiqs'],
    ['/ashiq-geyimi', 'ashiqs'],
    ['/hava/goyce-gulu', 'havas'],
    ['/notlar', 'havas'],
    ['/seir/x', 'poems'],
    ['/arxiv/foto', 'archive'],
    ['/media', 'archive'],
    ['/yer/kend-a', 'goyce'],
    ['/haqqinda/elaqe', 'about'],
    ['/axtaris', null],
    ['/ashiqlarx', null],
  ])('%s → %s', (path, id) => {
    expect(sectionFor(path, nav)).toBe(id);
  });
});
