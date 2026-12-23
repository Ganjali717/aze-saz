import { describe, expect, it } from 'vitest';
import blocksGo from '../../../../../backend/internal/cms/blocks.go?raw';
import themeGo from '../../../../../backend/internal/cms/theme.go?raw';
import type { Block, PageDoc } from '../../blocks/types';
import { BLOCKS, cleanPage, countChanges, missing, slugOf } from './blockModel';
import { PRESETS, STANDARD, badPairs, type ThemeRules } from './themeModel';

const b = (id: string, x: Partial<Block> = {}): Block => ({ id, type: 'quote', text: { az: id }, ...x });
const page = (...blocks: Block[]): PageDoc => ({ blocks });

describe('blocks of a page', () => {
  it('knows the blocks and the fields the server knows', () => {
    const list = /var blockTypes = [^\n]*\n([\s\S]*?)\n}/.exec(blocksGo)?.[1] ?? '';
    const strings = (s: string | undefined) => [...(s ?? '').matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    const server: Record<string, { fields: (string | undefined)[]; needs: (string | undefined)[] }> = {};
    for (const [, name, body] of list.matchAll(/"([a-z-]+)":\s*({}|{(?:\[\]string{[^}]*}|nil), (?:\[\]string{[^}]*}|nil)})/g)) {
      const [takes, needs] = [...(body ?? '').matchAll(/\[\]string{([^}]*)}/g)].map((m) => m[1]);
      server[name ?? ''] = { fields: strings(takes), needs: strings(needs) };
    }
    expect(Object.keys(server)).toHaveLength(Object.keys(BLOCKS).length);
    expect(Object.fromEntries(Object.entries(BLOCKS).map(([k, v]) => [k, { fields: v.fields, needs: v.needs }]))).toEqual(server);
  });

  it('counts what is not published: changed, moved, new, gone', () => {
    const live = page(b('a'), b('b'), b('c'));
    expect(countChanges(live, live)).toBe(0);
    expect(countChanges(page(b('a', { text: { az: 'x' } }), b('b'), b('c')), live)).toBe(1);
    expect(countChanges(page(b('a'), b('b'), b('c'), b('d')), live)).toBe(1);
    expect(countChanges(page(b('a'), b('c')), live)).toBe(1);
    expect(countChanges(page(b('b'), b('a'), b('c')), live)).toBe(2);
  });

  it('sends no empty fields and says what is missing', () => {
    const draft: Block = { id: 'x', type: 'cta', heading: { az: ' ' }, buttons: [{ label: { az: 'Yaz' }, to: '' }], limit: 3 };
    expect(cleanPage(page(draft)).blocks).toEqual([{ id: 'x', type: 'cta' }]);
    expect(missing(draft)).toEqual(['heading', 'buttons']);
    expect(missing({ ...draft, hidden: true })).toEqual([]);
  });

  it('makes an address of a title', () => {
    expect(slugOf('Göyçə Aşıq Şənliyi — 2026!')).toBe('goyce-asiq-senliyi-2026');
    expect(slugOf('İRS')).toBe('irs');
  });
});

describe('ready palettes', () => {
  const colors = Object.fromEntries([...(/ThemeColors = map\[string\]string{([^}]*)}/.exec(themeGo)?.[1] ?? '').matchAll(/"(\w+)":\s*"(#[0-9a-f]{6})"/g)].map((m) => [m[1], m[2]])) as Record<string, string>;
  const pairs = [...themeGo.matchAll(/{"(\w+)", "(\w+)", ([\d.]+)}/g)].map((m) => ({ text: m[1] ?? '', on: m[2] ?? '', min: Number(m[3]) }));
  const rules: ThemeRules = { colors, pairs, fonts: {} };

  it.each(PRESETS.map((p) => [p.id, p] as const))('%s can be published', (_, p) => {
    expect(pairs.length).toBeGreaterThan(20);
    expect(badPairs({ ...STANDARD, colors: p.colors }, rules).map((x) => `${x.text}/${x.on} ${x.ratio.toFixed(2)}`)).toEqual([]);
    for (const k of Object.keys(p.colors)) expect(colors).toHaveProperty(k);
  });
  it('a pale text is refused', () => {
    expect(badPairs({ ...STANDARD, colors: { muted: '#b0a898' } }, rules).length).toBeGreaterThan(0);
  });
});
