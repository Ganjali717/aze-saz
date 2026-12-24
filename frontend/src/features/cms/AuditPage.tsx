import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys, type AuditEntry, type EditorsInfo, type ItemDoc, type Principal } from './api';
import { DiffView } from './DiffView';
import { errorText } from './errors';
import { personName, when } from './hello';
import { grouped } from './journal';
import { Choices, Menu } from './Menu';
import { useActionLabel } from './msg';
import { Pagination } from './Pagination';
import { useListUrl, type PageOf } from './paging';
import { QueryError } from './QueryError';
import { useToast } from './toastContext';
import { useTitles } from './useTitles';
import type { Version } from './Versions';

const GROUPS = ['text', 'publish', 'media', 'team', 'site'] as const;
const DAYS = { today: 0, week: 7, month: 30 } as const;
const NOT_ITEMS = ['user', 'submission', 'featured', 'site', 'settings', 'upload', 'folder'];

/** «Audit tarixçəsi» (mockup A15): who did what, what differed, and the way
 * back to any state of a material. */
export function AuditPage({ user }: { user: Principal }) {
  const { t } = useI18n();
  const act = useActionLabel();
  const allowed = user.role === 'super_admin' || user.role === 'science_editor';
  const url = useListUrl('audit', ['actor', 'group', 'days']);
  const { actor, group, days } = url.values;
  const top = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [error, setError] = useState('');
  const people = useQuery({ queryKey: cmsKeys.editors, queryFn: () => cms<EditorsInfo>('GET', '/cms/editors'), staleTime: 60_000, enabled: allowed });
  const since = () => {
    if (!(days in DAYS)) return '';
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - DAYS[days as keyof typeof DAYS]);
    return d.toISOString();
  };
  const ask = (page: number, size: number) => cms<PageOf<AuditEntry>>('GET', `/cms/audit?${new URLSearchParams({ actor, group, since: since(), page: String(page), pageSize: String(size) }).toString()}`);
  const q = useQuery({
    queryKey: ['cms', 'audit', 'all', url.query],
    queryFn: () => ask(url.page, url.size),
    placeholderData: keepPreviousData,
    enabled: allowed,
  });
  const items = q.data?.items ?? [];
  const isItem = (e: AuditEntry) => Boolean(e.entityKind && e.entityId && !NOT_ITEMS.includes(e.entityKind));
  const title = useTitles(items.filter(isItem).map((e) => `${e.entityKind ?? ''}:${e.entityId ?? ''}`));
  if (!allowed) return <p className="note">{t('cms.noAccess')}</p>;
  // The file holds everything under the filter, not the page only.
  const exportJSON = async () => {
    const all: AuditEntry[] = [];
    for (let n = 1, pages = 1; n <= Math.min(pages, 100); n++) {
      const part = await ask(n, 100);
      pages = Math.ceil(part.total / 100);
      all.push(...part.items);
    }
    const blob = new Blob([JSON.stringify(all, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'audit.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const filter = (label: string, value: string, options: { value: string; label: string }[], set: (v: string) => void) => (
    <Menu label={value ? `${label}: ${options.find((x) => x.value === value)?.label ?? value}` : label} active={value !== ''}>
      <Choices value={value} options={[{ value: '', label: t('cms.filter.all') }, ...options]} onChoose={set} />
    </Menu>
  );
  const what = (e: AuditEntry) => {
    const name = isItem(e) ? title(e.entityKind ?? '', e.entityId ?? '') : undefined;
    const say = act(e.action).toLocaleLowerCase('az');
    return name ? `«${name}» — ${say}` : `${act(e.action)}${isItem(e) ? ` · ${t('cms.audit.gone')}` : ''}`;
  };
  const who = (e: AuditEntry) => (!e.actor || e.actor === 'system' ? t('cms.audit.system') : e.actor === user.email ? t('cms.list.you') : e.actor === 'cli' ? 'CLI' : personName(e.actor));
  return (
    <>
      <div className="cms-site-head">
        <div>
          <p>{t('cms.audit.note')}</p>
          <h1 className="cms-title">{t('cms.nav.audit')}</h1>
        </div>
        <button type="button" className="cms-btn" onClick={() => { setError(''); exportJSON().catch((e: unknown) => { setError(errorText(e, t)); }); }} disabled={items.length === 0}>⬇ {t('cms.export')}</button>
      </div>
      <div className="cms-moves cms-audit-filters">
        {filter(t('cms.team.person'), actor, (people.data?.editors ?? []).map((p) => ({ value: p.email, label: personName(p.email) })), (v) => { url.set({ actor: v }); })}
        {filter(t('cms.team.action'), group, GROUPS.map((g) => ({ value: g, label: t(`cms.audit.g.${g}`) })), (v) => { url.set({ group: v }); })}
        {filter(t('cms.audit.date'), days, (Object.keys(DAYS) as (keyof typeof DAYS)[]).map((d) => ({ value: d, label: t(`cms.audit.d.${d}`) })), (v) => { url.set({ days: v }); })}
      </div>
      <QueryError error={q.error} />
      {error && <p className="cms-site-msg" role="alert">{error}</p>}
      <ul ref={top} tabIndex={-1} aria-label={t('cms.nav.audit')} aria-busy={q.isPending || q.isPlaceholderData} className="cms-journal">
        {q.isPending && Array.from({ length: 10 }, (_, i) => <li key={i} aria-hidden="true" className="wait"><span className="skeleton" /></li>)}
        {grouped(items).map((e) => {
          const has = isItem(e) || Object.keys(e.diff ?? {}).length > 0;
          return (
            <li key={e.id}>
              <div>
                <time dateTime={e.at}>{when(e.at)}</time>
                <b title={e.actor}>{who(e)}</b>
                <span>
                  {what(e)}
                  {e.times > 1 && <small> × {e.times}</small>}
                </span>
                {has && (
                  <button type="button" className="cms-btn plain" aria-expanded={open === e.id} aria-label={`${t('cms.audit.diff')}: ${what(e)}, ${when(e.at)}`} onClick={() => { setOpen(open === e.id ? null : e.id); }}>
                    {t('cms.audit.diff')}
                  </button>
                )}
              </div>
              {open === e.id && <Details e={e} item={isItem(e)} title={title(e.entityKind ?? '', e.entityId ?? '')} />}
            </li>
          );
        })}
      </ul>
      {q.data?.total === 0 && <p className="cms-side-card muted">{t('cms.noHistory')}</p>}
      <Pagination page={url.page} size={url.size} total={q.data?.total} onPage={url.setPage} onSize={url.setSize} top={top} settled={q.isSuccess && !q.isPlaceholderData} />
    </>
  );
}

function Details({ e, item, title }: { e: AuditEntry; item: boolean; title?: string }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  const kind = e.entityKind ?? '';
  const id = e.entityId ?? '';
  // Every save is a version and a line of the journal, written together: the
  // state after this line is the last version not younger than it.
  const versions = useQuery({ queryKey: cmsKeys.versions(kind, id), queryFn: () => cms<{ items: Version[] }>('GET', `/cms/items/${kind}/${encodeURIComponent(id)}/versions`), enabled: item && title !== undefined });
  const at = new Date(e.at).getTime() + 1500;
  const list = versions.data?.items ?? [];
  const then = list.find((v) => new Date(v.savedAt).getTime() <= at);
  const newest = then !== undefined && then === list[0];
  const restore = async () => {
    if (!then) return;
    setAsking(false);
    try {
      await cms<ItemDoc>('POST', `/cms/items/${kind}/${encodeURIComponent(id)}/versions/${String(then.n)}/restore`);
      await qc.invalidateQueries({ queryKey: ['cms'] });
      toast({ text: t('cms.audit.restored').replace('{title}', title ?? '') });
    } catch (err) {
      setError(errorText(err, t));
    }
  };
  return (
    <div className="cms-journal-more">
      <DiffView diff={e.diff} />
      {error && <p className="cms-site-msg" role="alert">{error}</p>}
      {item && title !== undefined && (
        <p>
          <Link className="cms-btn" to={`${paths.cms()}/material/${kind}/${encodeURIComponent(id)}`}>{t('cms.audit.open')} →</Link>{' '}
          {then && !newest && !asking && <button type="button" className="cms-btn" onClick={() => { setAsking(true); }}>↺ {t('cms.audit.restore')}</button>}
          {newest && <span className="muted">{t('cms.audit.current')}</span>}
        </p>
      )}
      {asking && (
        <p className="cms-site-msg" role="alert">
          {t('cms.audit.ask').replace('{when}', when(e.at))}{' '}
          <button type="button" autoFocus className="cms-btn primary" onClick={() => void restore()}>{t('cms.yes')}</button>{' '}
          <button type="button" className="cms-btn" onClick={() => { setAsking(false); }}>{t('cms.cancel')}</button>
        </p>
      )}
    </div>
  );
}
