import type { Poem } from '../../api/types';

const MAX = 90;

/** The first line of the text that the page of the poem shows first. */
export function firstLine(p: Pick<Poem, 'text'>): string | null {
  for (const s of [p.text.published, p.text.normalized, p.text.original, p.text.transcription]) {
    const line = s?.split('\n').map((x) => x.trim()).find(Boolean);
    if (line) return line.length > MAX ? `${line.slice(0, MAX).replace(/\s+\S*$/, '')}…` : line;
  }
  return null;
}
