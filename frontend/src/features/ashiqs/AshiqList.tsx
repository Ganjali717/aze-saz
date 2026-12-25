import { Link } from 'react-router-dom';
import { useMeta } from '../../api/meta';
import type { AshiqCard as AshiqCardData } from '../../api/types';
import { paths } from '../../app/paths';
import { toneAt } from '../../components/ui/tone';
import { useI18n } from '../../i18n/context';
import { useLabels } from '../../lib/labels';
import { AlphabetBar } from '../catalog/AlphabetBar';
import { useCatalog, usePlaces } from '../catalog/api';
import { FacetGroup } from '../catalog/FacetGroup';
import { CatalogShell, ViewSwitch } from '../catalog/CatalogShell';
import { ListBody } from '../catalog/ListBody';
import { quickOf } from '../catalog/quick';
import { useListParams } from '../catalog/useListParams';
import { AshiqCard } from './AshiqCard';
import { Icon } from '../../components/ui/Icon';
import { GitFork, Hourglass, LayoutGrid } from '../../components/ui/icons';
import { useTerm } from '../../lib/terms';

const KEYS = ['q', 'role', 'period', 'place', 'genre', 'letter', 'view'] as const;

// Ashiq catalog: the API sorts by name in the Azerbaijani alphabet without
// the «Aşıq» prefix (TZ v2 §3.A), so the UI never re-sorts.
export function AshiqList() {
  const term = useTerm();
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
    <div className="people">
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
      <section key={k} className="period-group" aria-label={term(k)}>
        <h2 className="period-title">{term(k)}</h2>
        {cards(groups.get(k) ?? [])}
      </section>
    ));
  };

  return (
    <CatalogShell
      head={{ crumbs: [{ label: t('nav.ashiqs') }], eyebrow: t('ashiqs.eyebrow'), title: t('ashiqs.title'), lead: t('ashiqs.lead'), noun: 'home.lead.ashiqs' }}
      total={list.data ? list.total : undefined}
      waiting={list.isPending}
      quick={[...quickOf('role', (list.facets.role ?? []).filter((r) => r.value === 'ustad'), () => t('nav.ashiqs.masters'), filters.role), ...quickOf('period', list.facets.period, term, filters.period, 5)]}
      values={values}
      onQuick={(k, v) => { set(k as (typeof KEYS)[number], v); }}
      search={{ value: filters.q, placeholder: t('ashiqs.searchPlaceholder'), onChange: (v) => { set('q', v); } }}
      views={
        <ViewSwitch options={[{ id: undefined, label: t('ashiqs.viewAlphabet'), icon: LayoutGrid }, { id: 'period', label: t('ashiqs.viewPeriod'), icon: Hourglass }]} current={view} onChange={(v) => { set('view', v); }}>
          <Link className="chip" to={paths.lineage()}>
            <Icon of={GitFork} size={16} />{t('ashiqs.viewLineage')}
          </Link>
        </ViewSwitch>
      }
      strip={<AlphabetBar alphabet={meta.data?.alphabet ?? []} counts={list.facets.letter ?? []} selected={filters.letter} onChange={(v) => { set('letter', v); }} />}
      facets={
        <>
          <FacetGroup title={t('ashiqs.role')} values={list.facets.role ?? []} selected={filters.role} label={(v) => option('ashiqRoles', v)} onChange={(v) => { set('role', v); }} />
          <FacetGroup title={t('ashiqs.period')} values={list.facets.period ?? []} selected={filters.period} label={term} onChange={(v) => { set('period', v); }} />
          <FacetGroup title={t('ashiqs.place')} values={list.facets.place ?? []} selected={filters.place} label={placeName} onChange={(v) => { set('place', v); }} />
          <FacetGroup title={t('ashiqs.genre')} values={list.facets.genre ?? []} selected={filters.genre} label={(v) => taxonomy('poem_genre', v)} onChange={(v) => { set('genre', v); }} />
        </>
      }
      active={active}
      onReset={reset}
      summary={list.isSuccess && `${t('list.total')}: ${String(list.total)} · ${t('ashiqs.sortNote')}`}
    >
          <ListBody
            loading={list.isPending}
            error={list.isLoadingError}
            onRetry={() => void list.refetch()}
            empty={list.isSuccess && list.items.length === 0}
            onReset={active ? reset : undefined}
            hasMore={list.hasNextPage}
            loadingMore={list.isFetchingNextPage}
        moreError={list.isFetchNextPageError}
            onMore={() => void list.fetchNextPage()}
          >
            {byPeriod ? grouped() : cards(list.items)}
          </ListBody>
    </CatalogShell>
  );
}
