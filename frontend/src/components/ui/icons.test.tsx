import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Icon } from './Icon';
import { Buta, Play, SazMark, Search } from './icons';

const files = import.meta.glob<string>(['/src/**/*.{ts,tsx,css}', '!/src/**/*.test.{ts,tsx}', '!/src/test/**'], { query: '?raw', import: 'default', eager: true });

/** Signs that a font draws as it likes, or as an emoji: ▦ ⬇ ✕ ▶ ⋮ 🔗 → */
const SIGN = /[\p{So}\u2190-\u21ff\u2300-\u23ff\u2500-\u27ff\u2900-\u2bff\u22ee-\u22f1\u{1f000}-\u{1faff}]/u;
const bare = (source: string) =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ''))
    .replace(/(^|[\s;{(])\/\/[^\n]*/gm, '$1')
    // © and № are letters of print, ⌘ is the name of a key; «from → to» inside a
    // sentence is punctuation.
    .replace(/[©°№⌘]/g, '')
    .replace(/\} → \$\{/g, '');

describe('icons', () => {
  it('no sign of a font stands for an icon: <Icon of={…} /> does', () => {
    const bad = Object.entries(files).flatMap(([f, s]) => bare(s).split('\n').flatMap((l, i) => (SIGN.test(l) ? [`${f}:${String(i + 1)} ${l.trim().slice(0, 100)}`] : [])));
    expect(bad).toEqual([]);
  });
  it('and none is drawn by hand on the 24 px grid', () => {
    const bad = Object.entries(files).filter(([f, s]) => !f.endsWith('/ui/marks.tsx') && /<svg[^>]*viewBox="0 0 24 24"/.test(s)).map(([f]) => f);
    expect(bad).toEqual([]);
  });
  it('only ./icons names the library', () => {
    expect(Object.entries(files).filter(([f, s]) => !f.endsWith('/ui/icons.ts') && s.includes("'lucide-react'")).map(([f]) => f)).toEqual([]);
  });

  it('is a picture without words, or says its label', () => {
    const { container } = render(<><Icon of={Search} /><Icon of={Play} label="Dinlə" solid size={24} /><Icon of={Buta} size={16} side="before" /><Icon of={SazMark} /></>);
    const all = [...container.querySelectorAll('svg')];
    expect(all.map((x) => [x.getAttribute('width'), x.getAttribute('stroke-width'), x.getAttribute('aria-hidden')])).toEqual([['1.25rem', '1.75', 'true'], ['1.5rem', '1.75', null], ['1rem', '2', 'true'], ['1.25rem', '1.75', 'true']]);
    expect(screen.getByRole('img', { name: 'Dinlə' }).getAttribute('fill')).toBe('currentColor');
  });
});
