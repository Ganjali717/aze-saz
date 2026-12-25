import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n/context';
import { joinItems, markHits, type Hit } from './find';
import { isCancelled, textLayerOf, type PDFDocumentProxy } from './pdf';

// iOS Safari gives no picture for a canvas over 16 million points.
const MAX_POINTS = 16_000_000;

interface Layer {
  divs: HTMLElement[];
  starts: number[];
}

/** One page of the file: the picture, and over it the text to select, to
 * search and for a screen reader. */
export function PdfPage({ doc, number, width, zoom, hits, now, onShown }: { doc: PDFDocumentProxy; number: number; width: number; zoom: number; hits: Hit[]; now?: Hit; onShown: (hasText: boolean) => void }) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number; scale: number } | null>(null);
  const [layer, setLayer] = useState<Layer | null>(null);
  const [state, setState] = useState<'busy' | 'ready' | 'error'>('busy');
  const shown = useRef(onShown);
  useEffect(() => { shown.current = onShown; });

  useEffect(() => {
    if (width <= 0) return;
    let live = true;
    const cancelled = () => !live;
    let stop: (() => void) | undefined;
    const draw = async () => {
      setState('busy');
      setLayer(null);
      const page = await doc.getPage(number);
      if (!live) return;
      const base = page.getViewport({ scale: 1 });
      const scale = (width / base.width) * zoom;
      const view = page.getViewport({ scale });
      const dense = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_POINTS / (view.width * view.height)));
      const [c, box] = [canvas.current, text.current];
      const ctx = c?.getContext('2d');
      if (!c || !box || !ctx) return;
      setSize({ w: Math.floor(view.width), h: Math.floor(view.height), scale });
      c.width = Math.floor(view.width * dense);
      c.height = Math.floor(view.height * dense);
      const task = page.render({ canvas: c, canvasContext: ctx, viewport: view, transform: [dense, 0, 0, dense, 0, 0] });
      stop = () => { task.cancel(); };
      box.replaceChildren();
      await task.promise;
      const l = await textLayerOf(page, box, scale);
      const items = (await page.getTextContent()).items.filter((x) => 'str' in x);
      // A newer page or size has taken the place.
      if (cancelled()) return;
      setLayer({ divs: l.textDivs, starts: joinItems(items).starts });
      setState('ready');
      shown.current(items.some((x) => x.str.trim() !== ''));
      page.cleanup();
    };
    draw().catch((e: unknown) => { if (live && !isCancelled(e)) setState('error'); });
    return () => {
      live = false;
      stop?.();
    };
  }, [doc, number, width, zoom]);

  useEffect(() => {
    if (!layer) return;
    markHits(layer.divs, layer.starts, hits, now);
    text.current?.querySelector('mark.now')?.scrollIntoView({ block: 'center', inline: 'center' });
  }, [layer, hits, now]);

  return (
    <div className="pdf-page" aria-busy={state === 'busy'} style={size ? { width: size.w, height: size.h, ['--total-scale-factor' as string]: size.scale } : { width, aspectRatio: '0.707' }}>
      <canvas ref={canvas} aria-hidden="true" />
      <div ref={text} className="pdf-text" role="document" aria-label={t('reader.pageOf').replace('{n}', String(number)).replace('{all}', String(doc.numPages))} />
      {state === 'error' && <p className="pdf-error" role="alert">{t('reader.pageError')}</p>}
    </div>
  );
}
