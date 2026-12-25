import type { Notation } from '../api/types';
import { paths } from '../app/paths';
import { useCatalog } from '../features/catalog/api';
import { CatalogShell } from '../features/catalog/CatalogShell';
import { FacetGroup } from '../features/catalog/FacetGroup';
import { ListBody } from '../features/catalog/ListBody';
import { useListParams } from '../features/catalog/useListParams';
import { NotationCards } from '../features/havas/NotationCards';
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
      <CatalogShell
        head={{ crumbs: [{ label: t('nav.havas'), to: paths.havas() }, { label: t('notations.title') }], eyebrow: t('notations.eyebrow'), title: t('notations.title'), lead: t('notations.lead') }}
        total={list.data ? list.total : undefined}
        search={{ value: values.q, placeholder: t('notations.searchPlaceholder'), onChange: (v) => { set('q', v); } }}
        facets={<FacetGroup title={t('poems.hava')} values={list.facets.hava ?? []} selected={values.hava} label={names.hava} onChange={(v) => { set('hava', v); }} />}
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
          skeletons={3}
          cols={4}
        >
          <NotationCards items={list.items} />
        </ListBody>
      </CatalogShell>
    </div>
  );
}
