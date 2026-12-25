import { azFold, foldWithMap } from '../../lib/azNormalize';

/** A place in the text of a page: from character to character. */
export interface Hit {
  page: number;
  start: number;
  end: number;
}

/** The pieces of text of a page as one string. A piece on a new line is a
 * new word, a word cut at the end of a line («sə-» «nət») is one. */
export function joinItems(items: readonly { str: string; hasEOL?: boolean }[]): { text: string; starts: number[] } {
  let text = '';
  const starts: number[] = [];
  for (const x of items) {
    starts.push(text.length);
    text += x.str;
    if (x.hasEOL) text += ' ';
  }
  return { text, starts };
}

/** Every place of the words on a page, by the rules of the site's search:
 * «isgenderin» finds «İsgəndərin». */
export function findIn(text: string, query: string, page: number): Hit[] {
  const q = azFold(query);
  if (!q) return [];
  const { folded, starts, ends } = foldWithMap(text);
  const out: Hit[] = [];
  for (let i = folded.indexOf(q); i >= 0; i = folded.indexOf(q, i + q.length)) {
    out.push({ page, start: starts[i] ?? 0, end: ends[i + q.length - 1] ?? text.length });
  }
  return out;
}

/** Marks the hits of a page in its text layer. `divs` stand for the items in
 * the same order. The chosen one gets `now`. */
export function markHits(divs: readonly HTMLElement[], starts: readonly number[], hits: readonly Hit[], now?: Hit) {
  divs.forEach((div, i) => {
    const text = div.textContent;
    const from = starts[i] ?? 0;
    const here = hits.filter((h) => h.start < from + text.length && h.end > from);
    if (!div.querySelector('mark') && here.length === 0) return;
    const parts: (Node | string)[] = [];
    let at = 0;
    for (const h of here) {
      const [a, b] = [Math.max(0, h.start - from), Math.min(text.length, h.end - from)];
      if (a > at) parts.push(text.slice(at, a));
      const m = document.createElement('mark');
      if (h === now) m.className = 'now';
      m.textContent = text.slice(a, b);
      parts.push(m);
      at = b;
    }
    if (at < text.length) parts.push(text.slice(at));
    div.replaceChildren(...parts);
  });
}
