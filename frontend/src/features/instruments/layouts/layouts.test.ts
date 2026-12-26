import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import real from '../../../../../backend/internal/seed/data/reference_items.json';
import { hasModel, modelAuthor } from '../models';
import { LAYOUTS, type Drawn } from '.';

const records = real.instruments as unknown as { slug: string; parts: { key: string }[] }[];

describe.each(Object.keys(LAYOUTS) as Drawn[])('%s', (slug) => {
  const { setup, pieces, marks, metres } = LAYOUTS[slug];
  const file = `../assets/${slug}.glb`;
  const b = readFileSync(file);
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')) as { nodes: { name: string; mesh?: number }[] };

  it('has the parts of the API, each in the model, on the picture and in the list', () => {
    expect(records.find((i) => i.slug === slug)?.parts.map((p) => p.key)).toEqual(setup.parts);
    expect(Object.keys(marks)).toEqual(setup.parts);
    expect(Object.keys(setup.views)).toEqual(setup.parts);
    const inFile = json.nodes.filter((n) => n.mesh !== undefined).map((n) => n.name);
    expect(inFile.filter((n) => !pieces[n])).toEqual(slug === 'balaban' ? ['Qisqac'] : []);
    expect([...new Set(inFile.map((n) => pieces[n]).filter(Boolean))].sort()).toEqual([...setup.parts].sort());
  });

  it('is named with its author, tall as it says, and no heavier than the saz', () => {
    expect(hasModel(slug)).toBe(true);
    expect(modelAuthor(slug)).toBe('Ganjali İmanov');
    expect(metres).toBeGreaterThan(0.3);
    expect(statSync(file).size).toBeLessThanOrEqual(statSync('../assets/saz.glb').size);
  });
});

it('the holes of the fingers are in front, that of the thumb at the back', () => {
  for (const slug of ['balaban', 'zurna'] as const) {
    const { arxa, barmaq } = LAYOUTS[slug].setup.views;
    expect(arxa?.mark[2]).toBeLessThan(0);
    expect(barmaq?.faces?.[2]).toBeGreaterThan(0);
    expect(arxa?.mark[1]).toBeGreaterThan(barmaq?.mark[1] ?? 10);
  }
});
