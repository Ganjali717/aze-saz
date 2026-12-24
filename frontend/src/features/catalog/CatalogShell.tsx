import { useState, type ReactNode, type ComponentProps } from 'react';
import { PageHead, type Crumb } from '../../components/ui/PageHead';
import type { MessageKey } from '../../i18n/az';
import { useI18n } from '../../i18n/context';
import { FilterLayout } from './FilterLayout';
import { SearchField } from './SearchField';
import { Icon } from '../../components/ui/Icon';

export interface ViewOption {
  id: string | undefined;
  label: string;
  icon?: ComponentProps<typeof Icon>['of'];
}

/** Words of the dark head; `noun` follows the number of records. */
export interface CatalogHead {
  crumbs: Crumb[];
  eyebrow: string;
  title: string;
  lead: string;
  noun?: MessageKey;
}

/** A filter offered as a pill beside the search. */
export interface Quick {
  key: string;
  value: string;
  label: string;
}

// A list page of the mockups (S01, S03, S05 …): the head with the search and
// the main filters, then the results. All the filters are behind «Filtrlər».
export function CatalogShell({
  head,
  total,
  quick = [],
  values = {},
  onQuick,
  search,
  views,
  strip,
  facets,
  active,
  onReset,
  summary,
  waiting = false,
  children,
}: {
  head: CatalogHead;
  /** All records under the filter, once known. */
  total?: number;
  quick?: Quick[];
  values?: Record<string, string | undefined>;
  onQuick?: (key: string, value: string | undefined) => void;
  search: { value: string | undefined; placeholder: string; onChange: (v: string | undefined) => void };
  views?: ReactNode;
  strip?: ReactNode;
  facets: ReactNode;
  active: boolean;
  onReset: () => void;
  summary?: ReactNode;
  /** The first answer has not come yet. */
  waiting?: boolean;
  children: ReactNode;
}) {
  const { t, tn } = useI18n();
  // Once: a filter chosen later changes the list in its place.
  const [started, setStarted] = useState(!waiting);
  if (!waiting && !started) setStarted(true);
  const isOn = (q: Quick) => values[q.key] === q.value;
  const none = !quick.some(isOn);
  const pick = (q: Quick | null) => {
    const on = quick.find(isOn);
    if (on && on.key !== q?.key) onQuick?.(on.key, undefined);
    if (q) onQuick?.(q.key, isOn(q) ? undefined : q.value);
  };
  return (
    <>
      <PageHead
        crumbs={head.crumbs}
        eyebrow={head.noun && total !== undefined && !active ? tn(total, head.noun) : head.eyebrow}
        title={head.title}
        head={{ description: head.lead }}
      >
        <p className="phead-lead">{head.lead}</p>
        <div className="phead-tools">
          <SearchField value={search.value} placeholder={search.placeholder} onChange={search.onChange} />
          {quick.length > 0 && (
            <div className="pills" role="group" aria-label={t('list.quick')}>
              <button type="button" className="pill" aria-pressed={none} onClick={() => { pick(null); }}>
                {t('search.all')}
              </button>
              {quick.map((q) => (
                <button key={`${q.key}=${q.value}`} type="button" className="pill" aria-pressed={isOn(q)} onClick={() => { pick(q); }}>
                  {q.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </PageHead>
      {/* The filters in the head come with the first answer: what is under
          them waits, or it would be pushed down. */}
      {!started ? <div className="catalog-wait" /> : <div className="wrap catalog">
        {strip}
        <FilterLayout facets={facets} active={active} onReset={onReset} views={views} summary={summary ?? (total === undefined ? null : `${t('list.total')}: ${String(total)}`)}>
          {children}
        </FilterLayout>
      </div>}
    </>
  );
}

export function ViewSwitch({ options, current, onChange, children }: { options: ViewOption[]; current: string | undefined; onChange: (v: string | undefined) => void; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="view-switch" role="group" aria-label={t('list.view')}>
      {options.map((o) => (
        <button key={o.id ?? 'default'} type="button" aria-pressed={o.id === current} className={o.id === current ? 'chip on' : 'chip'} onClick={() => { onChange(o.id); }}>
          {o.icon && <Icon of={o.icon} size={16} />}{o.label}
        </button>
      ))}
      {children}
    </div>
  );
}
