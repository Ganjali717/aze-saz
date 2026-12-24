import { expect, it } from 'vitest';
import { drawing, type BuilderDoc, type BuilderLink } from './model';

const ashiq = (id: string, workflow = 'published') => ({ id, slug: `s-${id}`, displayName: id, glyph: 'A', period: '', place: '', birthYear: null, deathYear: null, workflow });
const link = (from: string, to: string, x: Partial<BuilderLink> = {}): BuilderLink => ({ id: from + to, relationId: '', state: 'live', type: 'teacher_of', from, to, sourceId: 'k', page: null, status: 'confirmed', note: null, years: null, snippet: '', actorEmail: '', ...x });
const doc = (links: BuilderLink[], hideUnproven = false): BuilderDoc => ({ ashiqs: [ashiq('a'), ashiq('b'), ashiq('c', 'draft')], links, suggestions: [], pins: { a: 2, gone: 1 }, pinsChanged: false, warnings: [], versions: [], sources: { k: 'Kitab' }, hideUnproven });
const pairs = (d: BuilderDoc, site?: boolean) => drawing(d, site).edges.map((e) => e.from + e.to);

it('draws every link in the builder, and on the site only what visitors get', () => {
  const d = doc([link('a', 'b'), link('a', 'c'), link('b', 'a', { state: 'removed' })]);
  expect(pairs(d)).toEqual(['s-as-b', 's-as-c', 's-bs-a']);
  expect(pairs(d, true)).toEqual(['s-as-b']);
  expect(drawing(d).pins).toEqual({ 's-a': 2 });
});

it('leaves out links without a proof when the settings hide them', () => {
  const links = [link('a', 'b', { status: 'checking' })];
  expect(pairs(doc(links), true)).toHaveLength(1);
  expect(pairs(doc(links, true), true)).toEqual([]);
  expect(pairs(doc([link('a', 'b', { sourceId: null })], true), true)).toEqual([]);
});
