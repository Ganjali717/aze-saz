import { useInfiniteQuery, useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { QueryError } from './QueryError';
import { useLabel } from './msg';
import { cms, cmsKeys, type ItemSummary, type Principal, type Workflow } from './api';
import { Flow } from './Flow';
import { FLOW, KINDS, canEdit, canPublish } from './model';
import { errorText } from './errors';
import { useToast } from './toastContext';
import { useMove } from './useMove';

const FORWARD: Partial<Record<Workflow, Workflow>> = { draft: 'in_edit', in_edit: 'in_review', in_review: 'approved', approved: 'published' };
const BACK: Partial<Record<Workflow, Workflow>> = { in_edit: 'draft', in_review: 'draft', approved: 'draft', published: 'archived', archived: 'draft' };

// «Materiallar»: KPIs by workflow, filters and the material table.
export function Desk({ user }: { user: Principal }) {
  const { t } = useI18n();
  const lbl = useLabel();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const kind = params.get('kind') ?? '';
  const workflow = params.get('workflow') ?? '';
  const q = params.get('q') ?? '';
  const [newKind, setNewKind] = useState<string>(user.role === 'media_archivist' ? 'media' : 'ashiq');
  const [error, setError] = useState('');

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };

  const counts = useQueries({
    queries: FLOW.slice(0, 4).map((w) => ({
      queryKey: cmsKeys.items({ workflow: w, count: '1' }),
      queryFn: () => cms<{ items: ItemSummary[]; nextCursor: string | null }>('GET', `/cms/items?workflow=${w}&limit=100`),
    })),
  });

  const list = useInfiniteQuery({
    queryKey: cmsKeys.items({ kind, workflow, q }),
    initialPageParam: '',
    queryFn: ({ pageParam }) => {
      const s = new URLSearchParams({ limit: '50' });
      if (kind) s.set('kind', kind);
      if (workflow) s.set('workflow', workflow);
      if (q) s.set('q', q);
      if (pageParam) s.set('cursor', pageParam);
      return cms<{ items: ItemSummary[]; nextCursor: string | null }>('GET', `/cms/items?${s.toString()}`);
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  const toast = useToast();
  const moveItem = useMove();
  const move = async (it: ItemSummary, to: Workflow) => {
    setError('');
    try {
      toast(await moveItem(it.kind, it.id, it.title || it.slug, it.workflow, to));
    } catch (e) {
      setError(errorText(e, t));
    }
  };

  const allowed = (it: ItemSummary, to: Workflow | undefined) => {
    if (!to || !canEdit(user.role, it.kind)) return false;
    const needsPublish = !(it.workflow === 'draft' && to === 'in_edit') && !(it.workflow === 'in_edit' && (to === 'in_review' || to === 'draft'));
    return !needsPublish || canPublish(user.role);
  };

  return (
    <>
      <QueryError error={list.error} />
      <div className="kpis">
        {FLOW.slice(0, 4).map((w, i) => {
          const r = counts[i]?.data;
          const n = r ? `${String(r.items.length)}${r.nextCursor ? '+' : ''}` : '…';
          return (
            <button key={w} type="button" className={workflow === w ? 'kpi on' : 'kpi'} onClick={() => { set('workflow', workflow === w ? '' : w); }}>
              <b>{n}</b>
              <small>{t(`cms.wf.${w}`)}</small>
            </button>
          );
        })}
      </div>
      <div className="cms-bar">
        <span className="muted">{canPublish(user.role) ? t('cms.canPublish') : t('cms.cannotPublish')}</span>
        <div className="cms-new">
          <label className="sr-only" htmlFor="cms-new-kind">
            {t('cms.newKind')}
          </label>
          <select id="cms-new-kind" className="sel" value={newKind} onChange={(e) => { setNewKind(e.target.value); }}>
            {KINDS.filter((k) => canEdit(user.role, k)).map((k) => (
              <option key={k} value={k}>
                {lbl(`cms.kind.${k}`, k)}
              </option>
            ))}
          </select>
          <button type="button" className="btn sm" onClick={() => void navigate(`${paths.cms()}/yeni/${newKind}`)}>
            {t('cms.newItem')}
          </button>
        </div>
      </div>
      <div className="cms-filters" role="search">
        <label>
          {t('cms.filter.search')}
          <input type="search" className="sel" defaultValue={q} onChange={(e) => { set('q', e.target.value.trim()); }} maxLength={200} />
        </label>
        <label>
          {t('cms.filter.kind')}
          <select className="sel" value={kind} onChange={(e) => { set('kind', e.target.value); }}>
            <option value="">{t('cms.filter.all')}</option>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {lbl(`cms.kind.${k}`, k)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('cms.filter.workflow')}
          <select className="sel" value={workflow} onChange={(e) => { set('workflow', e.target.value); }}>
            <option value="">{t('cms.filter.all')}</option>
            {[...FLOW, 'archived' as const].map((w) => (
              <option key={w} value={w}>
                {t(`cms.wf.${w}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && (
        <p className="note pom" role="alert">
          {error}
        </p>
      )}
      <div className="table-wrap" tabIndex={0} role="region" aria-label={t('cms.nav.material')}>
        <table className="t">
          <thead>
            <tr>
              <th scope="col">{t('cms.col.material')}</th>
              <th scope="col">{t('cms.col.type')}</th>
              <th scope="col">{t('cms.col.workflow')}</th>
              <th scope="col">{t('cms.col.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={`${it.kind}/${it.id}`}>
                <td>
                  <Link to={`${paths.cms()}/material/${it.kind}/${encodeURIComponent(it.id)}`}>
                    <b>{it.title || it.slug}</b>
                  </Link>
                  <br />
                  <small className="muted">
                    {it.slug}
                    {it.isSample ? ` · ${t('card.sample')}` : ''}
                  </small>
                </td>
                <td>
                  <span className="badge">{lbl(`cms.kind.${it.kind}`, it.kind)}</span>
                </td>
                <td>
                  <Flow state={it.workflow} />
                </td>
                <td className="nowrap">
                  <button type="button" className="btn sm" disabled={!allowed(it, FORWARD[it.workflow])} onClick={() => void move(it, FORWARD[it.workflow] as Workflow)}>
                    {t('cms.forward')}
                  </button>{' '}
                  <button type="button" className="btn light sm" disabled={!allowed(it, BACK[it.workflow])} onClick={() => void move(it, BACK[it.workflow] as Workflow)}>
                    {t('cms.backward')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {list.isPending && <p role="status">{t('page.loading')}</p>}
      {list.isSuccess && items.length === 0 && <p className="muted">{t('cms.empty')}</p>}
      {list.hasNextPage && (
        <button type="button" className="btn light sm" onClick={() => void list.fetchNextPage()} disabled={list.isFetchingNextPage}>
          {t('cms.more')}
        </button>
      )}
      <div className="note">{t('cms.publishNote')}</div>
    </>
  );
}
