import { useCallback, useEffect, useMemo, useRef, useState, type TouchEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Icon } from '../../components/ui/Icon';
import { ArrowLeft, ArrowRight, ArrowDown, ArrowUp, Maximize, Minimize, Search, X, ZoomIn, ZoomOut } from '../../components/ui/icons';
import { useI18n } from '../../i18n/context';
import { useFull } from '../../lib/useFull';
import { PdfPage } from './PdfPage';
import type { PDFDocumentProxy } from './pdf';
import { useFind } from './useFind';
import './reader.css';

const ZOOMS = [1, 1.25, 1.5, 2, 3] as const;
/** The page of the file in the address: a link opens the same page. */
const PAGE = 'sehife';

export function Reader({ doc, title }: { doc: PDFDocumentProxy; title: string }) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useSearchParams();
  const all = doc.numPages;
  const wanted = Number(search.get(PAGE) ?? 1);
  const page = Number.isInteger(wanted) ? Math.min(Math.max(wanted, 1), all) : 1;
  const [zoom, setZoom] = useState(0);
  const [width, setWidth] = useState(0);
  const [typed, setTyped] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const [words, setWords] = useState('');
  const [hasText, setHasText] = useState(true);
  const { full, enter, leave } = useFull(box);
  const find = useFind(doc);
  const here = useMemo(() => find.hits.filter((h) => h.page === page), [find.hits, page]);

  const go = useCallback((n: number) => {
    const to = Math.min(Math.max(n, 1), all);
    setTyped(null);
    setSearch((prev) => {
      const next = new URLSearchParams(prev);
      if (to === 1) next.delete(PAGE);
      else next.set(PAGE, String(to));
      return next;
    }, { replace: true, preventScrollReset: true });
    sheet.current?.scrollTo({ top: 0, left: 0 });
  }, [all, setSearch]);

  // The page is as wide as its place, and not wider than a book.
  useEffect(() => {
    const el = sheet.current;
    if (!el) return;
    const seen = new ResizeObserver(([e]) => { if (e) setWidth(Math.min(Math.floor(e.contentRect.width), 900)); });
    seen.observe(el);
    return () => { seen.disconnect(); };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return;
      const to = { ArrowRight: page + 1, PageDown: page + 1, ArrowLeft: page - 1, PageUp: page - 1, Home: 1, End: all }[e.key];
      if (to !== undefined) {
        e.preventDefault();
        go(to);
      } else if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(z + 1, ZOOMS.length - 1));
      else if (e.key === '-') setZoom((z) => Math.max(z - 1, 0));
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); };
  }, [page, all, go]);

  // A finger across the page turns it; on an enlarged one it moves the page.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    const p = e.touches[0];
    touch.current = e.touches.length === 1 && p && zoom === 0 ? { x: p.clientX, y: p.clientY } : null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    const [from, p] = [touch.current, e.changedTouches[0]];
    touch.current = null;
    if (!from || !p || !window.getSelection()?.isCollapsed) return;
    const [dx, dy] = [p.clientX - from.x, p.clientY - from.y];
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) go(page + (dx < 0 ? 1 : -1));
  };
  const openFind = () => {
    setFinding(true);
    window.setTimeout(() => { field.current?.focus(); }, 0);
  };
  const closeFind = () => {
    setFinding(false);
    setWords('');
    find.clear();
    window.setTimeout(() => { box.current?.querySelector<HTMLElement>('[data-find]')?.focus(); }, 0);
  };
  const jump = () => {
    const n = Number(typed);
    if (typed?.trim() && Number.isInteger(n)) go(n);
    else setTyped(null);
  };
  const found = !find.query ? '' : find.hits.length > 0 ? `${String(find.at + 1)} / ${String(find.hits.length)}` : find.busy ? t('reader.searching') : t(hasText ? 'reader.notFound' : 'reader.noText');

  return (
    <div ref={box} className={`reader${full ? ' reader--full' : ''}`} role="region" aria-label={title}>
      <div className="reader-bar">
        <div className="reader-group">
          <button type="button" className="reader-btn" aria-label={t('reader.prev')} disabled={page === 1} onClick={() => { go(page - 1); }}><Icon of={ArrowLeft} /></button>
          <label className="reader-at">
            <span className="sr-only">{t('reader.page')}</span>
            <input inputMode="numeric" value={typed ?? String(page)} onChange={(e) => { setTyped(e.target.value); }} onFocus={(e) => { e.target.select(); }} onBlur={jump} onKeyDown={(e) => { if (e.key === 'Enter') jump(); }} />
            <span>/ {all}</span>
          </label>
          <button type="button" className="reader-btn" aria-label={t('reader.next')} disabled={page === all} onClick={() => { go(page + 1); }}><Icon of={ArrowRight} /></button>
        </div>
        <div className="reader-group">
          <button type="button" className="reader-btn" aria-label={t('reader.zoomOut')} disabled={zoom === 0} onClick={() => { setZoom(zoom - 1); }}><Icon of={ZoomOut} /></button>
          <button type="button" className="reader-btn" aria-label={t('reader.zoomIn')} disabled={zoom === ZOOMS.length - 1} onClick={() => { setZoom(zoom + 1); }}><Icon of={ZoomIn} /></button>
        </div>
        <div className="reader-group">
          <button type="button" className="reader-btn" data-find aria-label={t('reader.find')} aria-expanded={finding} onClick={() => { if (finding) closeFind(); else openFind(); }}><Icon of={Search} /></button>
          <button type="button" className="reader-btn" data-full aria-label={t(full ? 'reader.fullOff' : 'reader.full')} onClick={() => { if (full) leave(); else void enter(); }}><Icon of={full ? Minimize : Maximize} /></button>
        </div>
      </div>
      {finding && (
        <form className="reader-find" role="search" onSubmit={(e) => { e.preventDefault(); if (words === find.query && find.hits.length > 0) find.step(1, go); else void find.find(words, page, go); }}>
          <label>
            <span className="sr-only">{t('reader.find')}</span>
            <input ref={field} type="search" value={words} placeholder={t('reader.find')} onChange={(e) => { setWords(e.target.value); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFind(); } }} />
          </label>
          <button type="submit" className="btn">{t('reader.findGo')}</button>
          <button type="button" className="reader-btn" aria-label={t('reader.hitPrev')} disabled={find.hits.length === 0} onClick={() => { find.step(-1, go); }}><Icon of={ArrowUp} /></button>
          <button type="button" className="reader-btn" aria-label={t('reader.hitNext')} disabled={find.hits.length === 0} onClick={() => { find.step(1, go); }}><Icon of={ArrowDown} /></button>
          <button type="button" className="reader-btn" aria-label={t('reader.findClose')} onClick={closeFind}><Icon of={X} /></button>
          <p role="status">{found}</p>
        </form>
      )}
      <div ref={sheet} className={zoom === 0 ? 'reader-sheet reader-sheet--turn' : 'reader-sheet'} tabIndex={0} role="group" aria-label={t('reader.sheet')} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {width > 0 && <PdfPage doc={doc} number={page} width={width} zoom={ZOOMS[zoom] ?? 1} hits={here} now={find.hits[find.at]} onShown={setHasText} />}
      </div>
      <p className="sr-only" role="status">{t('reader.pageOf').replace('{n}', String(page)).replace('{all}', String(all))}</p>
    </div>
  );
}
