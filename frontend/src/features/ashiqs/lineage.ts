import type { AshiqCard, Lineage, SourceStatus } from '../../api/types';

export interface LineageNode {
  ashiq: AshiqCard;
  status: SourceStatus | null; // status of the edge from the teacher
  children: LineageNode[];
}

// Builds teacher → student trees from `teacher_of` edges. Roots are ashiqs
// who teach but have no recorded teacher. A cycle in bad data is cut.
export function buildTrees(data: Lineage): LineageNode[] {
  const bySlug = new Map(data.nodes.map((n) => [n.slug, n]));
  const edges = data.edges.filter((e) => e.type === 'teacher_of');
  const students = new Set(edges.map((e) => e.to));
  const order = (a: string, b: string) => data.nodes.findIndex((n) => n.slug === a) - data.nodes.findIndex((n) => n.slug === b);

  const grow = (slug: string, status: SourceStatus | null, seen: Set<string>): LineageNode | null => {
    const ashiq = bySlug.get(slug);
    if (!ashiq || seen.has(slug)) return null;
    const next = new Set(seen).add(slug);
    const children = edges
      .filter((e) => e.from === slug)
      .sort((a, b) => order(a.to, b.to))
      .map((e) => grow(e.to, e.status, next))
      .filter((n): n is LineageNode => n !== null);
    return { ashiq, status, children };
  };

  const roots = [...new Set(edges.map((e) => e.from))].filter((s) => !students.has(s)).sort(order);
  return roots.map((r) => grow(r, null, new Set())).filter((n): n is LineageNode => n !== null);
}

