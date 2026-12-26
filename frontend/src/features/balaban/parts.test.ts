import { readFileSync, statSync } from 'node:fs';
import { expect, it } from 'vitest';
import real from '../../../../backend/internal/seed/data/reference_items.json';
import { BALABAN, BALABAN_MARKS, BALABAN_PARTS, balabanPartOf } from './parts';

const FILE = '../assets/balaban.glb';

it('has the parts of the API, each in the model, on the picture and in the list', () => {
  const list = real.instruments as unknown as { slug: string; parts: { key: string }[] }[];
  expect(list.find((i) => i.slug === 'balaban')?.parts.map((p) => p.key)).toEqual([...BALABAN_PARTS]);
  expect(Object.keys(BALABAN_MARKS)).toEqual([...BALABAN_PARTS]);
  const b = readFileSync(FILE);
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')) as { nodes: { name: string; mesh?: number }[] };
  const pieces = json.nodes.filter((n) => n.mesh !== undefined).map((n) => n.name);
  expect(pieces.filter((n) => !balabanPartOf(n))).toEqual(['Qisqac']);
  expect(pieces.map(balabanPartOf).filter(Boolean).sort()).toEqual([...BALABAN_PARTS].sort());
});

it('goes from the reed down, and the hole of the thumb is at the back', () => {
  const at = (k: (typeof BALABAN_PARTS)[number]) => BALABAN.views[k].mark;
  expect(at('sixac')[1]).toBeGreaterThan(at('qamis')[1]);
  expect(at('qamis')[1]).toBeGreaterThan(at('arxa')[1]);
  expect(at('arxa')[1]).toBeGreaterThan(at('barmaq')[1]);
  expect(at('arxa')[2]).toBeLessThan(0);
});

it('is no heavier than the saz', () => {
  expect(statSync(FILE).size).toBeLessThanOrEqual(statSync('../assets/saz.glb').size);
});
