import type { Notation } from '../api/types';
import { paths } from '../app/paths';
import { PageHead } from '../components/ui/PageHead';
import { useCatalog } from '../features/catalog/api';
import { CatalogShell } from '../features/catalog/CatalogShell';
import { FacetGroup } from '../features/catalog/FacetGroup';
import { ListBody } from '../features/catalog/ListBody';
import { useListParams } from '../features/catalog/useListParams';
import { NotationRows } from '../features/havas/HavaTabs';
import { useI18n } from '../i18n/context';
import { useNames } from '../lib/names';
import '../features/catalog/catalog.css';

const KEYS = ['q', 'hava'] as const;

export function NotationsPage() {
  const { t } = useI18n();
  const names = useNames();
  const { values, set, reset, active } = useListParams(KEYS);
  const list = useCatalog<Notation>('/notations', values);
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('nav.havas'), to: paths.havas() }, { label: t('nav.havas.notations') }]} eyebrow={t('havas.eyebrow')} title={t('nav.havas.notations')} head={{ description: t('notations.lead') }}>
        <p className="phead-lead">{t('notations.lead')}</p>
      </PageHead>
      <CatalogShell
        search={{ value: values.q, placeholder: t('notations.searchPlaceholder'), onChange: (v) => { set('q', v); } }}
        facets={<FacetGroup title={t('poems.hava')} values={list.facets.hava ?? []} selected={values.hava} label={names.hava} onChange={(v) => { set('hava', v); }} />}
        active={active}
        onReset={reset}
        summary={list.isSuccess ? `${t('list.total')}: ${list.total}` : null}
      >
        <ListBody
          loading={list.isPending}
          error={list.isError}
          onRetry={() => void list.refetch()}
          empty={list.isSuccess && list.items.length === 0}
          onReset={active ? reset : undefined}
          hasMore={list.hasNextPage}
          loadingMore={list.isFetchingNextPage}
          onMore={() => void list.fetchNextPage()}
          skeletons={3}
          cols={2}
        >
          <NotationRows items={list.items} showHava />
        </ListBody>
      </CatalogShell>
    </div>
  );
}
