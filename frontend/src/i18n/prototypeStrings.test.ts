// UI texts = prototype v2 (docs/em/DECISIONS.md, 2026-12-21). Every visible
// string of docs/design/prototype-v2.html (inventory:
// docs/design/prototype-v2-strings.json) must either appear verbatim in the
// frontend sources, the seed or the API label dictionary, or be listed in
// prototype-exceptions.json with a reason. An exception that has since
// appeared in the sources fails the test, so the list only shrinks as pages
// are built.
import { describe, expect, it } from 'vitest';
import inventoryFile from '../../../docs/design/prototype-v2-strings.json';
import exceptions from './prototype-exceptions.json';

const REASONS = ['not-built', 'tz-v2', 'prototype-note', 'code', 'decision'];

interface Exception {
  text: string;
  reason: string;
  note?: string;
}

const sources: Record<string, string> = {
  ...import.meta.glob<string>(['/src/**/*.{ts,tsx,css,json}', '!/src/**/*.test.{ts,tsx}', '!/src/test/**', '!/src/i18n/prototype-exceptions.json'], { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob<string>('../../../backend/internal/seed/data/*.json', { query: '?raw', import: 'default', eager: true }),
  // Labels of statuses, rights and taxonomies are served by the API (/meta).
  ...import.meta.glob<string>('../../../backend/internal/service/meta.go', { query: '?raw', import: 'default', eager: true }),
};
const corpus = Object.values(sources).join('\n');
const inventory = inventoryFile.strings.map((s) => s.text);
const listed = exceptions as Exception[];
// The arrows and signs of the prototype are icons now (EM 24.12): the words count.
const words = (t: string) => t.replace(/^[^\p{L}\p{N}«„"(]+ (?=\p{L})| [→↗↓]$/gu, '');

describe('UI texts match prototype v2', () => {
  it('reads the seed and the label dictionary', () => {
    expect(Object.keys(sources).some((k) => k.endsWith('seed/data/ashiqs.json'))).toBe(true);
    expect(Object.keys(sources).some((k) => k.endsWith('service/meta.go'))).toBe(true);
  });

  it('every prototype string is in the sources or listed as an exception', () => {
    const excepted = new Set(listed.map((e) => e.text));
    expect(inventory.filter((t) => !corpus.includes(t) && !corpus.includes(words(t)) && !excepted.has(t))).toEqual([]);
  });

  it('every exception has a known reason and names a prototype string', () => {
    const known = new Set(inventory);
    expect(listed.filter((e) => !REASONS.includes(e.reason) || !known.has(e.text))).toEqual([]);
  });

  it('no exception is already satisfied by the sources (remove it from the list)', () => {
    expect(listed.filter((e) => corpus.includes(e.text)).map((e) => e.text)).toEqual([]);
  });

  it('exceptions are unique', () => {
    const texts = listed.map((e) => e.text);
    expect(texts.length).toBe(new Set(texts).size);
  });
});
