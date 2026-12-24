import { useEffect, useRef, type RefObject } from 'react';
import { useI18n } from '../../i18n/context';
import { num } from './hello';
import { pagesShown, SIZES, type PageSize } from './paging';

interface Props {
  page: number;
  size: PageSize;
  /** undefined: the first answer has not come. */
  total?: number;
  onPage: (page: number, replace?: boolean) => void;
  onSize: (size: PageSize) => void;
  /** The list above: a new page is read from its top, with the focus there. */
  top: RefObject<HTMLElement | null>;
  /** The rows of this page are on the screen. */
  settled: boolean;
}

/** Under every list of the office: «51–100 / 1 137», the pages, the size. */
export function Pagination({ page, size, total, onPage, onSize, top, settled }: Props) {
  const { t } = useI18n();
  const turned = useRef(false);
  const pages = Math.max(1, Math.ceil((total ?? 0) / size));
  useEffect(() => {
    if (!settled || !turned.current) return;
    turned.current = false;
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [settled, page, size, top]);
  // Fewer rows than when the link was made, or the last row is gone.
  const beyond = total !== undefined && settled && page > pages;
  const back = useRef(onPage);
  useEffect(() => { back.current = onPage; });
  useEffect(() => { if (beyond) back.current(pages, true); }, [beyond, pages]);
  if (!total) return null;
  const go = (n: number) => {
    turned.current = true;
    onPage(n);
  };
  const from = (Math.min(page, pages) - 1) * size + 1;
  return (
    <div className="cms-paging">
      <p>{`${num(from)}–${num(Math.min(from + size - 1, total))} / ${num(total)}`}</p>
      {pages > 1 && (
        <nav aria-label={t('cms.page.nav')}>
          <button type="button" aria-label={t('cms.page.prev')} disabled={page <= 1} onClick={() => { go(page - 1); }}>‹</button>
          <span className="short">{`${num(page)} / ${num(pages)}`}</span>
          {pagesShown(page, pages).map((n, i) =>
            n === null ? (
              <span key={`gap-${String(i)}`} className="gap" aria-hidden="true">…</span>
            ) : (
              <button key={n} type="button" className="n" aria-label={t('cms.page.n').replace('{n}', num(n))} aria-current={n === page ? 'page' : undefined} onClick={() => { if (n !== page) go(n); }}>
                {num(n)}
              </button>
            ),
          )}
          <button type="button" aria-label={t('cms.page.next')} disabled={page >= pages} onClick={() => { go(page + 1); }}>›</button>
        </nav>
      )}
      {total > SIZES[0] && (
        <label>
          {t('cms.page.size')}
          <select className="sel" value={size} onChange={(e) => { onSize(Number(e.target.value) as PageSize); }}>
            {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

/** Rows that keep the place of the first answer. */
export function SkeletonRows({ cols, rows = 10 }: { cols: number; rows?: number }) {
  return Array.from({ length: rows }, (_, i) => (
    <tr key={i} aria-hidden="true" className="wait">
      {Array.from({ length: cols }, (_, k) => <td key={k}><span className="skeleton" /></td>)}
    </tr>
  ));
}
