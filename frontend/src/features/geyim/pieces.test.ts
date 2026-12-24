import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DRESS, DRESS_MARKS, DRESS_SAZ, DRESS_SAZ_MARKS, pieceOf } from './pieces';

const pieces = (file: string) => {
  const b = readFileSync(file);
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')) as { nodes: { name: string; mesh?: number }[] };
  return json.nodes.filter((n) => n.mesh !== undefined).map((n) => n.name);
};

describe('the dress of the ashiq', () => {
  it.each([
    ['alone', '../assets/geyim.glb', DRESS, DRESS_MARKS],
    ['with the saz', '../assets/geyim-sazla.glb', DRESS_SAZ, DRESS_SAZ_MARKS],
  ] as const)('%s: every piece is in the model, on the picture and in the list; only the mannequin is none', (_, file, setup, marks) => {
    const all = pieces(file);
    expect(all.filter((n) => !pieceOf(n))).toEqual(['Maneken']);
    expect([...new Set(all.map(pieceOf).filter(Boolean))].sort()).toEqual([...setup.parts].sort());
    expect(Object.keys(marks).sort()).toEqual([...setup.parts].sort());
  });
  it('goes from the hat down to the boots', () => {
    const y = DRESS.parts.map((k) => DRESS_MARKS[k]?.y ?? 0);
    expect(y).toEqual([...y].sort((a, b) => a - b));
    const height = DRESS.parts.map((k) => DRESS.views[k].mark[1]);
    expect(height).toEqual([...height].sort((a, b) => b - a));
  });
});
