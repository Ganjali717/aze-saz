import { expect, it } from 'vitest';
import { timeline } from './timeline';

const who = (slug: string) => ({ slug, displayName: slug, glyph: 'X', sourceStatus: 'checking', isSample: true, relation: 'teacher_of', relationStatus: 'checking' }) as never;

it('the line of life says only what is recorded', () => {
  expect(timeline({ birthYear: null, deathYear: null, teachers: [who('a')], students: [] })).toEqual([]);
  expect(timeline({ birthYear: 1821, deathYear: null, teachers: [], students: [] }).map((s) => s.kind)).toEqual(['born']);
  const full = timeline({ birthYear: 1821, deathYear: 1926, teachers: [who('a')], students: [who('b'), who('c')] });
  // No year is invented for the teacher and the pupils.
  expect(full.map((s) => [s.kind, s.year])).toEqual([['born', 1821], ['teacher', null], ['pupils', null], ['died', 1926]]);
});
