import { useCallback, useEffect, useRef, useState } from 'react';
import { findIn, joinItems, type Hit } from './find';
import type { PDFDocumentProxy } from './pdf';

/** Search in the whole file, page after page; what is found shows at once. */
export function useFind(doc: PDFDocumentProxy) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [at, setAt] = useState(-1);
  const [busy, setBusy] = useState(false);
  const run = useRef(0);
  const texts = useRef(new Map<number, string>());
  useEffect(() => () => { run.current++; }, []);

  const find = useCallback(async (q: string, from: number, go: (page: number) => void) => {
    const me = ++run.current;
    setQuery(q);
    setHits([]);
    setAt(-1);
    if (!q.trim()) { setBusy(false); return; }
    setBusy(true);
    const all: Hit[] = [];
    let chosen: Hit | undefined;
    // From the open page to the end, then from the beginning.
    const order = Array.from({ length: doc.numPages }, (_, i) => ((from - 1 + i) % doc.numPages) + 1);
    for (const n of order) {
      let text = texts.current.get(n);
      if (text === undefined) {
        const page = await doc.getPage(n);
        text = joinItems((await page.getTextContent()).items.filter((x) => 'str' in x)).text;
        texts.current.set(n, text);
      }
      if (run.current !== me) return;
      const here = findIn(text, q, n);
      if (here.length === 0) continue;
      all.push(...here);
      all.sort((a, b) => a.page - b.page || a.start - b.start);
      setHits([...all]);
      if (!chosen) {
        chosen = here[0];
        go(n);
      }
      setAt(chosen ? all.indexOf(chosen) : -1);
    }
    setBusy(false);
  }, [doc]);

  const step = (by: 1 | -1, go: (page: number) => void) => {
    if (hits.length === 0) return;
    const next = (at + by + hits.length) % hits.length;
    setAt(next);
    const hit = hits[next];
    if (hit) go(hit.page);
  };
  const clear = () => { run.current++; setQuery(''); setHits([]); setAt(-1); setBusy(false); };
  return { query, hits, at, busy, find, step, clear };
}
