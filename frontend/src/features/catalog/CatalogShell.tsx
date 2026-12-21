import type { ReactNode } from 'react';
import { useI18n } from '../../i18n/context';
import { filtersOpenByDefault } from './layout';
import { SearchField } from './SearchField';

export interface ViewOption {
  id: string | undefined;
  label: string;
}

// Toolbar (search + view switch), optional strip, filters column, results.
export function CatalogShell({
  search,
  views,
  strip,
  facets,
  active,
  onReset,
  summary,
  children,
}: {
  search: { value: string | undefined; placeholder: string; onChange: (v: string | undefined) => void };
  views?: { options: ViewOption[]; current: string | undefined; onChange: (v: string | undefined) => void };
  strip?: ReactNode;
  facets: ReactNode;
  active: boolean;
  onReset: () => void;
  summary: string | null;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="wrap catalog">
      <div className="toolbar">
        <SearchField value={search.value} placeholder={search.placeholder} onChange={search.onChange} />
        {views && (
          <div className="view-switch" role="group" aria-label={t('list.view')}>
            {views.options.map((o) => {
              const on = o.id === views.current;
              return (
                <button
                  key={o.id ?? 'default'}
                  type="button"
                  aria-pressed={on}
                  className={on ? 'chip on' : 'chip'}
                  onClick={() => {
                    views.onChange(o.id);
                  }}
                >
                  {o.label}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {strip}
      <div className="layout">
        <details className="side" open={filtersOpenByDefault()}>
          <summary>{t('list.filters')}</summary>
          {facets}
          {active && (
            <button type="button" className="link" onClick={onReset}>
              {t('list.reset')}
            </button>
          )}
        </details>
        <div className="results">
          <p className="results-meta" role="status">
            {summary}
          </p>
          {children}
        </div>
      </div>
    </div>
  );
}
