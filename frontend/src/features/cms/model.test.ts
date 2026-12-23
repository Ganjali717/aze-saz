import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { SHAPES, sidesOf } from './model';

it('knows the relations of the server', () => {
  const go = readFileSync('../backend/internal/domain/relation.go', 'utf8');
  const name = new Map([...go.matchAll(/(Rel\w+)\s+RelationType = "(\w+)"/g)].map((m) => [m[1], m[2]]));
  const server = [...go.matchAll(/^\t(Rel\w+):\s+\{(.*)\},$/gm)].flatMap((m) =>
    [...(m[2] ?? '').matchAll(/\{Kind(\w+), Kind(\w+)\}/g)].map((x) => [name.get(m[1]), x[1]?.toLowerCase(), x[2]?.toLowerCase()].join(' ')),
  );
  expect(server.length).toBeGreaterThan(15);
  expect(SHAPES.map((s) => s.join(' ')).sort()).toEqual(server.sort());
});

it('offers both directions, the own ones first', () => {
  expect(sidesOf('poem').map((s) => `${s.type}.${s.dir}.${s.other}`)).toEqual(['sung_to.out.hava', 'author_of.in.ashiq', 'about.in.publication']);
  expect(sidesOf('news')).toEqual([]);
});
