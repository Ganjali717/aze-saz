import { useEffect, useState } from 'react';
import { isMissing, openPdf, type PDFDocumentProxy } from './pdf';

type State = { is: 'busy' } | { is: 'open'; doc: PDFDocumentProxy } | { is: 'missing' } | { is: 'error' };

/** The file of a publication, open while the page is. `again` asks anew. */
export function useDocument(url: string) {
  const [state, setState] = useState<State>({ is: 'busy' });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    const cancelled = () => !live;
    let close: (() => void) | undefined;
    openPdf(url)
      .then(async (task) => {
        close = () => { void task.destroy(); };
        if (cancelled()) { close(); return; }
        const doc = await task.promise;
        if (live) setState({ is: 'open', doc });
      })
      .catch((e: unknown) => { if (live) setState({ is: isMissing(e) ? 'missing' : 'error' }); });
    return () => {
      live = false;
      close?.();
    };
  }, [url, turn]);
  return { state, again: () => { setState({ is: 'busy' }); setTurn((n) => n + 1); } };
}
