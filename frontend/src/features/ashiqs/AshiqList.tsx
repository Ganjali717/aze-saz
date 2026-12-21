import { useMeta } from '../../api/meta';
import type { AshiqCard as AshiqCardData } from '../../api/types';
import { toneAt } from '../../components/ui/tone';
import { useI18n } from '../../i18n/context';
import { useLabels } from '../../lib/labels';
import { AlphabetBar } from '../catalog/AlphabetBar';
import { useCatalog, usePlaces } from '../catalog/api';
import { FacetGroup } from '../catalog/FacetGroup';
import { ListBody } from '../catalog/ListBody';
import { SearchField } from '../catalog/SearchField';
import { useListParams } from '../catalog/useListParams';
import { AshiqCard } from './AshiqCard';

const KEYS = ['q', 'role', 'period', 'place', 'genre', 'letter', 'view'] as const;

// Filters start open beside the list on desktop and collapsed above it on
// narrow screens, where they would push the results down when facets load.
function filtersOpenByDefault(): boolean {
  return typeof window.matchMedia !== 'function' || window.matchMedia('(min-width: 861px)').matches;
}

// Ashiq catalog: the API sorts by name in the Azerbaijani alphabet without
// the «Aşıq» prefix (TZ v2 §3.A), so the UI never re-sorts.
export function AshiqList() {
  const { t } = useI18n();
  const meta = useMeta();
  const places = usePlaces();
  const { option, taxonomy } = useLabels();
  const { values, set, reset, active } = useListParams(KEYS);
  const { view, ...filters } = values;
  const list = useCatalog<AshiqCardData>('/ashiqs', filters);

  const placeName = (slug: string) => places.data?.items.find((p) => p.slug === slug)?.name ?? slug;
  const byPeriod = view === 'period';

  const cards = (items: AshiqCardData[], offset = 0) => (
    <div className="grid g3">
      {items.map((a, i) => (
        <AshiqCard key={a.id} ashiq={a} tone={toneAt(i + offset)} />
      ))}
    </div>
  );

  // view=period: group the (alphabetical) results under period headings in
  // the order /meta lists the periods.
  const grouped = () => {
    const order = meta.data?.periods ?? [];
    const groups = new Map<string, AshiqCardData[]>();
    for (const a of list.items) {
      const k = a.period ?? t('meta.periodUnknown');
      groups.set(k, [...(groups.get(k) ?? []), a]);
    }
    const keys = [...groups.keys()].sort((x, y) => {
      const ix = order.indexOf(x);
      const iy = order.indexOf(y);
      return (ix < 0 ? order.length : ix) - (iy < 0 ? order.length : iy);
    });
    return keys.map((k) => (
      <section key={k} className="period-group" aria-label={k}>
        <h2 className="period-title">{k}</h2>
        {cards(groups.get(k) ?? [])}
      </section>
    ));
  };

  return (
    <div className="wrap catalog">
      <div className="toolbar">
        <SearchField
          value={filters.q}
          placeholder={t('ashiqs.searchPlaceholder')}
          onChange={(v) => {
            set('q', v);
          }}
        />
        <div className="view-switch" role="group" aria-label={t('list.view')}>
          <button
            type="button"
            aria-pressed={!byPeriod}
            className={byPeriod ? 'chip' : 'chip on'}
            onClick={() => {
              set('view', undefined);
            }}
          >
            {t('ashiqs.viewAlphabet')}
          </button>
          <button
            type="button"
            aria-pressed={byPeriod}
            className={byPeriod ? 'chip on' : 'chip'}
            onClick={() => {
              set('view', 'period');
            }}
          >
            {t('nav.ashiqs.periods')}
          </button>
        </div>
      </div>
      <AlphabetBar
        alphabet={meta.data?.alphabet ?? []}
        counts={list.facets.letter ?? []}
        selected={filters.letter}
        onChange={(v) => {
          set('letter', v);
        }}
      />
      <div className="layout">
        <details className="side" open={filtersOpenByDefault()}>
          <summary>{t('list.filters')}</summary>
          <FacetGroup title={t('ashiqs.role')} values={list.facets.role ?? []} selected={filters.role} label={(v) => option('ashiqRoles', v)} onChange={(v) => { set('role', v); }} />
          <FacetGroup title={t('ashiqs.period')} values={list.facets.period ?? []} selected={filters.period} label={(v) => v} onChange={(v) => { set('period', v); }} />
          <FacetGroup title={t('ashiqs.place')} values={list.facets.place ?? []} selected={filters.place} label={placeName} onChange={(v) => { set('place', v); }} />
          <FacetGroup title={t('ashiqs.genre')} values={list.facets.genre ?? []} selected={filters.genre} label={(v) => taxonomy('poem_genre', v)} onChange={(v) => { set('genre', v); }} />
          {active && (
            <button type="button" className="link" onClick={reset}>
              {t('list.reset')}
            </button>
          )}
        </details>
        <div className="results">
          <p className="results-meta" role="status">
            {list.isSuccess && `${t('list.total')}: ${list.total} · ${t('ashiqs.sortNote')}`}
          </p>
          <ListBody
            loading={list.isPending}
            error={list.isError}
            onRetry={() => void list.refetch()}
            empty={list.isSuccess && list.items.length === 0}
            onReset={active ? reset : undefined}
            hasMore={list.hasNextPage}
            loadingMore={list.isFetchingNextPage}
            onMore={() => void list.fetchNextPage()}
          >
            {byPeriod ? grouped() : cards(list.items)}
          </ListBody>
        </div>
      </div>
    </div>
  );
}
