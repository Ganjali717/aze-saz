import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useI18n } from '../../i18n/context';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { FilterContext, type FilterChip } from './filterContext';

export const DRAWER_QUERY = '(max-width: 960px)';

// Filters column + results. Up to 960px (EM M2.9 rule 5) the filters move
// into a drawer opened by «Filtrlər (N)» with «Sıfırla» and «Tətbiq et»;
// the selected filters show as removable chips above the results. Filters
// apply at once (they live in the URL), so «Tətbiq et» only closes.
export function FilterLayout({
  facets,
  active,
  onReset,
  summary,
  children,
}: {
  facets: ReactNode;
  active: boolean;
  onReset: () => void;
  summary: ReactNode;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const narrow = useMediaQuery(DRAWER_QUERY);
  const [open, setOpen] = useState(false);
  const [chips, setChips] = useState<[string, FilterChip][]>([]);
  const panelId = useId();
  const titleId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);

  const register = useCallback((id: string, chip: FilterChip | undefined) => {
    setChips((prev) => {
      const rest = prev.filter(([k]) => k !== id);
      return chip ? [...rest, [id, chip]] : rest.length === prev.length ? prev : rest;
    });
  }, []);

  const drawer = narrow && open;
  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!drawer) return;
    panelRef.current?.querySelector<HTMLElement>('button, a[href]')?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [drawer]);

  // Escape closes the drawer; Tab stays inside it.
  function onKeyDown(e: KeyboardEvent) {
    if (!drawer) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== 'Tab' || !panelRef.current) return;
    const items = [...panelRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]')];
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  return (
    <div className="layout">
      {drawer && <div className="drawer-backdrop" onClick={close} aria-hidden="true" />}
      <FilterContext.Provider value={register}>
        <aside
          ref={panelRef}
          id={panelId}
          className={drawer ? 'side filter-panel open' : 'side filter-panel'}
          aria-labelledby={titleId}
          role={drawer ? 'dialog' : undefined}
          aria-modal={drawer ? true : undefined}
          onKeyDown={onKeyDown}
        >
          <div className="filter-head">
            <h2 id={titleId} className="filter-title">
              {t('list.filters')}
            </h2>
            {narrow && (
              <button type="button" className="icon-btn" aria-label={t('list.close')} onClick={close}>
                ✕
              </button>
            )}
          </div>
          {facets}
          {narrow ? (
            <div className="filter-actions">
              <button type="button" className="btn light" onClick={onReset} disabled={!active}>
                {t('list.resetShort')}
              </button>
              <button type="button" className="btn" onClick={close}>
                {t('list.apply')}
              </button>
            </div>
          ) : (
            active && (
              <button type="button" className="link" onClick={onReset}>
                {t('list.reset')}
              </button>
            )
          )}
        </aside>
      </FilterContext.Provider>
      <div className="results">
        {/* The outline needs a level between the page h1 and the card titles. */}
        <h2 className="sr-only">{t('list.results')}</h2>
        {narrow && (
          <div className="filter-bar">
            <button
              ref={triggerRef}
              type="button"
              className="btn light"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => {
                setOpen(true);
              }}
            >
              {t('list.filters')} ({chips.length})
            </button>
            {chips.length > 0 && (
              <ul className="filter-chips" aria-label={t('list.selected')}>
                {chips.map(([id, c]) => (
                  <li key={id}>
                    <button type="button" className="chip on" onClick={c.clear} aria-label={`${c.title}: ${c.label} — ${t('list.remove')}`}>
                      {c.label} <span aria-hidden="true">✕</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <p className="results-meta" role="status">
          {summary}
        </p>
        {children}
      </div>
    </div>
  );
}
