import { describe, expect, it } from 'vitest';
import { ashiqCard } from '../../test/fixtures';
import { buildTrees } from './lineage';

const nodes = ['a', 'b', 'c', 'd'].map((s) => ashiqCard(s, `Aşıq ${s.toUpperCase()}.`));

describe('buildTrees', () => {
  it('builds teacher → student trees from roots without a teacher', () => {
    const trees = buildTrees({
      nodes,
      edges: [
        { from: 'a', to: 'b', type: 'teacher_of', status: 'checking' },
        { from: 'b', to: 'c', type: 'teacher_of', status: 'confirmed' },
        { from: 'a', to: 'd', type: 'family_of', status: 'checking' },
      ],
    });
    expect(trees).toHaveLength(1);
    expect(trees[0]?.ashiq.slug).toBe('a');
    expect(trees[0]?.children.map((c) => c.ashiq.slug)).toEqual(['b']);
    expect(trees[0]?.children[0]?.children[0]?.status).toBe('confirmed');
  });

  it('survives a cycle in bad data', () => {
    const trees = buildTrees({
      nodes,
      edges: [
        { from: 'd', to: 'a', type: 'teacher_of', status: 'checking' },
        { from: 'a', to: 'b', type: 'teacher_of', status: 'checking' },
        { from: 'b', to: 'a', type: 'teacher_of', status: 'checking' },
      ],
    });
    expect(trees.map((t) => t.ashiq.slug)).toEqual(['d']);
    expect(trees[0]?.children[0]?.children[0]?.children).toEqual([]);
  });
});
