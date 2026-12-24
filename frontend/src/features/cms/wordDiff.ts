export interface Piece {
  text: string;
  /** Only in the old text, only in the new one, or in both. */
  kind: 'same' | 'old' | 'new';
}

// Above this many comparisons the changed middle is shown as a whole.
const MAX_CELLS = 4_000_000;

/** What changed between two texts, by words: spaces and line breaks count. */
export function wordDiff(was: string, now: string): Piece[] {
  const a = was.match(/\s+|[^\s]+/g) ?? [];
  const b = now.match(/\s+|[^\s]+/g) ?? [];
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;

  const out: Piece[] = [];
  const add = (kind: Piece['kind'], text: string) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (last?.kind === kind) last.text += text;
    else out.push({ kind, text });
  };
  add('same', a.slice(0, head).join(''));

  const x = a.slice(head, a.length - tail);
  const y = b.slice(head, b.length - tail);
  if (x.length * y.length > MAX_CELLS) {
    add('old', x.join(''));
    add('new', y.join(''));
  } else {
    // The longest common subsequence, from the end.
    const w = y.length + 1;
    const len = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--) {
      for (let j = y.length - 1; j >= 0; j--) {
        len[i * w + j] = x[i] === y[j] ? (len[(i + 1) * w + j + 1] ?? 0) + 1 : Math.max(len[(i + 1) * w + j] ?? 0, len[i * w + j + 1] ?? 0);
      }
    }
    let i = 0;
    let j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) {
        add('same', x[i] ?? '');
        i++;
        j++;
      } else if (j >= y.length || (i < x.length && (len[(i + 1) * w + j] ?? 0) >= (len[i * w + j + 1] ?? 0))) {
        add('old', x[i++] ?? '');
      } else {
        add('new', y[j++] ?? '');
      }
    }
  }
  add('same', a.slice(a.length - tail).join(''));
  return out;
}
