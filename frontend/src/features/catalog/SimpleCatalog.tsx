import type { ReactNode } from 'react';
import { CatalogShell } from './CatalogShell';
import { FacetGroup } from './FacetGroup';
import { ListBody } from './ListBody';
import { useCatalog } from './api';
import { useListParams } from './useListParams';
import { useI18n } from '../../i18n/context';

export interface FacetDef {
  key: string;
  title: string;
  label: (value: string) => string;
}

// A catalog page driven by config: API path, facets, and how to render the
// loaded items. Filters live in the URL (`q` plus one key per facet).
// T is the item type the caller's render() receives from the API page.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
export function SimpleCatalog<T>({
  path,
  facets,
  searchPlaceholder,
  cols = 3,
  render,
}: {
  path: string;
  facets: FacetDef[];
  searchPlaceholder: string;
  cols?: 2 | 3 | 4;
  render: (items: T[]) => ReactNode;
}) {
  const { t } = useI18n();
  const keys = ['q', ...facets.map((f) => f.key)];
  const { values, set, reset, active } = useListParams(keys);
  const list = useCatalog<T>(path, values);
  return (
    <CatalogShell
      search={{ value: values.q, placeholder: searchPlaceholder, onChange: (v) => { set('q', v); } }}
      facets={facets.map((f) => (
        <FacetGroup key={f.key} title={f.title} values={list.facets[f.key] ?? []} selected={values[f.key]} label={f.label} onChange={(v) => { set(f.key, v); }} />
      ))}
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
        cols={cols}
      >
        {render(list.items)}
      </ListBody>
    </CatalogShell>
  );
}
