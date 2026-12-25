import { Link } from 'react-router-dom';
import type { HavaCard as HavaCardData } from '../../api/types';
import { paths } from '../../app/paths';
import { Marks, StatusBadge } from '../../components/ui/Badges';
import { toneAt } from '../../components/ui/tone';
import { useI18n } from '../../i18n/context';
import { useLabels } from '../../lib/labels';
import { useNames } from '../../lib/names';
import { useCatalog } from '../catalog/api';
import { CatalogShell, ViewSwitch } from '../catalog/CatalogShell';
import { quickOf } from '../catalog/quick';
import { FacetGroup } from '../catalog/FacetGroup';
import { ListBody } from '../catalog/ListBody';
import { useListParams } from '../catalog/useListParams';
import { HavaCard } from './HavaCard';
import { useTerm } from '../../lib/terms';

const KEYS = ['q', 'group', 'feature', 'performer', 'view'] as const;

// view=passport: the passport fields of every hava in one table (TZ «Hava
// pasportları»), instead of cards.
function PassportTable({ items }: { items: HavaCardData[] }) {
  const term = useTerm();
  const { t } = useI18n();
  const { option } = useLabels();
  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label={t('nav.havas.passports')}>
      <table className="passports">
        <caption className="sr-only">{t('nav.havas.passports')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('havas.name')}</th>
            <th scope="col">{t('havas.group')}</th>
            <th scope="col">{t('havas.materials')}</th>
            <th scope="col">{t('havas.ashiqs')}</th>
            <th scope="col">{t('havas.status')}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((h) => (
            <tr key={h.id}>
              <th scope="row">
                <Link to={paths.hava(h.slug)}>{h.name}</Link> <Marks of={h} />
              </th>
              <td>{term(h.group) || t('meta.groupUnknown')}</td>
              <td>{h.features.map((f) => option('havaFeatures', f)).join(', ') || '—'}</td>
              <td>{h.ashiqs.map((a) => a.displayName).join(', ') || '—'}</td>
              <td>
                <StatusBadge status={h.sourceStatus} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function HavaList() {
  const term = useTerm();
  const { t } = useI18n();
  const { option } = useLabels();
  const names = useNames();
  const { values, set, reset, active } = useListParams(KEYS);
  const { view, ...filters } = values;
  const list = useCatalog<HavaCardData>('/havas', filters);
  const passport = view === 'passport';

  return (
    <CatalogShell
      head={{ crumbs: [{ label: t('nav.havas') }], eyebrow: t('havas.eyebrow'), title: t('havas.title'), lead: t('havas.lead'), noun: 'home.lead.havas' }}
      total={list.data ? list.total : undefined}
      waiting={list.isPending}
      quick={[...quickOf('feature', list.facets.feature, (v) => option('havaFeatures', v), filters.feature, 3), ...quickOf('group', list.facets.group, term, filters.group, 3)]}
      values={values}
      onQuick={(k, v) => { set(k as (typeof KEYS)[number], v); }}
      search={{ value: filters.q, placeholder: t('havas.searchPlaceholder'), onChange: (v) => { set('q', v); } }}
      views={<ViewSwitch options={[{ id: undefined, label: t('havas.viewCards') }, { id: 'passport', label: t('nav.havas.passports') },]} current={view} onChange={(v) => { set('view', v); }} />}
      facets={
        <>
          <FacetGroup title={t('havas.group')} values={list.facets.group ?? []} selected={filters.group} label={term} onChange={(v) => { set('group', v); }} />
          <FacetGroup title={t('havas.materials')} values={list.facets.feature ?? []} selected={filters.feature} label={(v) => option('havaFeatures', v)} onChange={(v) => { set('feature', v); }} />
          <FacetGroup title={t('havas.performer')} values={list.facets.performer ?? []} selected={filters.performer} label={names.ashiq} onChange={(v) => { set('performer', v); }} />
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
        {passport ? (
          <PassportTable items={list.items} />
        ) : (
          <div className="grid g4">
            {list.items.map((h, i) => (
              <HavaCard key={h.id} hava={h} tone={toneAt(i + 1)} />
            ))}
          </div>
        )}
      </ListBody>
    </CatalogShell>
  );
}
