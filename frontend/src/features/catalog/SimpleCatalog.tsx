import type { ReactNode } from 'react';
import { CatalogShell, ViewSwitch, type CatalogHead, type ViewOption } from './CatalogShell';
import { FacetGroup } from './FacetGroup';
import { ListBody } from './ListBody';
import { useCatalog } from './api';
import { quickOf } from './quick';
import { useListParams } from './useListParams';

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
  head,
  path,
  facets,
  searchPlaceholder,
  cols = 3,
  tabs,
  render,
}: {
  head: CatalogHead;
  path: string;
  facets: FacetDef[];
  searchPlaceholder: string;
  cols?: 2 | 3 | 4;
  /** A filter shown as tabs over the list, such as books and articles. */
  tabs?: { key: string; options: ViewOption[] };
  render: (items: T[]) => ReactNode;
}) {
  const keys = ['q', ...(tabs ? [tabs.key] : []), ...facets.map((f) => f.key)];
  const { values, set, reset, active } = useListParams(keys);
  const [first] = facets;
  const list = useCatalog<T>(path, values);
  return (
    <CatalogShell
      head={head}
      total={list.data ? list.total : undefined}
      waiting={list.isPending}
      quick={first && quickOf(first.key, list.facets[first.key], first.label, values[first.key])}
      values={values}
      onQuick={set}
      search={{ value: values.q, placeholder: searchPlaceholder, onChange: (v) => { set('q', v); } }}
      facets={facets.map((f) => (
        <FacetGroup key={f.key} title={f.title} values={list.facets[f.key] ?? []} selected={values[f.key]} label={f.label} onChange={(v) => { set(f.key, v); }} />
      ))}
      views={tabs && <ViewSwitch options={tabs.options} current={values[tabs.key]} onChange={(v) => { set(tabs.key, v); }} />}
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
        cols={cols}
      >
        {render(list.items)}
      </ListBody>
    </CatalogShell>
  );
}
