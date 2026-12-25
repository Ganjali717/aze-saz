import type { Poem } from '../../api/types';
import { PageHead } from '../../components/ui/PageHead';
import { useI18n } from '../../i18n/context';
import { useLabels } from '../../lib/labels';
import { useNames } from '../../lib/names';
import { useCatalog } from '../catalog/api';
import { CatalogShell, ViewSwitch } from '../catalog/CatalogShell';
import { quickOf } from '../catalog/quick';
import { FacetGroup } from '../catalog/FacetGroup';
import { ListBody } from '../catalog/ListBody';
import { useListParams } from '../catalog/useListParams';
import { PoemCard } from './PoemCard';

const KEYS = ['q', 'genre', 'topic', 'author', 'hava', 'view'] as const;

export function PoemList() {
  const { t } = useI18n();
  const { taxonomy } = useLabels();
  const names = useNames();
  const { values, set, reset, active } = useListParams(KEYS);
  const { view, ...filters } = values;
  const list = useCatalog<Poem>('/poems', filters);
  const byTopic = view === 'topic';

  const cards = (items: Poem[]) => (
    <div className="grid g3">
      {items.map((p) => (
        <PoemCard key={p.id} poem={p} />
      ))}
    </div>
  );

  // «Mövzu üzrə axtarış»: loaded poems grouped by topic, topics A→Z by the
  // order the API facet lists them.
  const grouped = () => {
    const order = (list.facets.topic ?? []).map((f) => f.value);
    const groups = new Map<string, Poem[]>();
    for (const p of list.items) {
      const k = p.topic ?? t('poems.topicUnknown');
      groups.set(k, [...(groups.get(k) ?? []), p]);
    }
    const keys = [...groups.keys()].sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      return (ia < 0 ? order.length : ia) - (ib < 0 ? order.length : ib);
    });
    return keys.map((k) => (
      <section key={k} className="period-group" aria-label={k}>
        <h2 className="period-title">{k}</h2>
        {cards(groups.get(k) ?? [])}
      </section>
    ));
  };

  // Not one poem has its text yet: nothing to search or filter.
  if (list.isSuccess && !active && list.total === 0) {
    return (
      <>
        <PageHead crumbs={[{ label: t('nav.poems') }]} eyebrow={t('poems.eyebrow')} title={t('poems.title')} head={{ description: t('poems.soonText') }} />
        <div className="wrap catalog">
          <div className="empty" role="status">
            <h2>{t('poems.soon')}</h2>
            <p>{t('poems.soonText')}</p>
          </div>
        </div>
      </>
    );
  }

  return (
    <CatalogShell
      head={{ crumbs: [{ label: t('nav.poems') }], eyebrow: t('poems.eyebrow'), title: t('poems.title'), lead: t('poems.lead'), noun: 'home.lead.poems' }}
      total={list.data ? list.total : undefined}
      waiting={list.isPending}
      quick={quickOf('genre', list.facets.genre, (v) => taxonomy('poem_genre', v), filters.genre)}
      values={values}
      onQuick={(k, v) => { set(k as (typeof KEYS)[number], v); }}
      search={{ value: filters.q, placeholder: t('poems.searchPlaceholder'), onChange: (v) => { set('q', v); } }}
      views={<ViewSwitch options={[{ id: undefined, label: t('poems.viewAll') }, { id: 'topic', label: t('nav.poems.byTopic') },]} current={view} onChange={(v) => { set('view', v); }} />}
      facets={
        <>
          <FacetGroup title={t('ashiqs.genre')} values={list.facets.genre ?? []} selected={filters.genre} label={(v) => taxonomy('poem_genre', v)} onChange={(v) => { set('genre', v); }} />
          <FacetGroup title={t('poems.topic')} values={list.facets.topic ?? []} selected={filters.topic} label={(v) => v} onChange={(v) => { set('topic', v); }} />
          <FacetGroup title={t('poems.author')} values={list.facets.author ?? []} selected={filters.author} label={names.ashiq} onChange={(v) => { set('author', v); }} />
          <FacetGroup title={t('poems.hava')} values={list.facets.hava ?? []} selected={filters.hava} label={names.hava} onChange={(v) => { set('hava', v); }} />
        </>
      }
      active={active}
      onReset={reset}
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
        {byTopic ? grouped() : cards(list.items)}
      </ListBody>
    </CatalogShell>
  );
}
