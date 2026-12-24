import type { AshiqDetail } from '../../api/types';

export interface Step {
  year: number | null;
  kind: 'born' | 'teacher' | 'pupils' | 'died';
  names: { slug: string; name: string }[];
}

/** «Həyat yolu» from what the record says and nothing else. Without a single
 * known year there is no line to draw. */
export function timeline(a: Pick<AshiqDetail, 'birthYear' | 'deathYear' | 'teachers' | 'students'>): Step[] {
  if (a.birthYear === null && a.deathYear === null) return [];
  const names = (l: AshiqDetail['teachers']) => l.map((x) => ({ slug: x.slug, name: x.displayName }));
  const out: Step[] = [{ year: a.birthYear, kind: 'born', names: [] }];
  if (a.teachers.length > 0) out.push({ year: null, kind: 'teacher', names: names(a.teachers) });
  if (a.students.length > 0) out.push({ year: null, kind: 'pupils', names: names(a.students) });
  if (a.deathYear !== null) out.push({ year: a.deathYear, kind: 'died', names: [] });
  return out;
}
