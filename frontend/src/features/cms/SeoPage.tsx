import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { useI18n } from '../../i18n/context';
import { Pagination, SkeletonRows } from './Pagination';
import { useListUrl, type PageOf } from './paging';
import { QueryError } from './QueryError';
import { cms, cmsKeys, type Principal } from './api';
import { ago, num, personName, when } from './hello';
import { useToast } from './toastContext';
import { errorText } from './errors';
import { ExportMenu } from './ExportMenu';
import { Icon } from '../../components/ui/Icon';
import { ArrowUpRight, X } from '../../components/ui/icons';

interface Redirect {
  id: number;
  from: string;
  to: string;
  note: string | null;
  actorEmail: string;
  createdAt: string;
}

interface SitemapStatus {
  urls: number;
  builtAt: string;
  url: string;
  auto: number;
}

// SEO: the 301 redirect manager and the sitemap. Slug changes add their
// redirects by themselves; here editors add moves of old site addresses.
export function SeoPage({ user }: { user: Principal }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const allowed = user.role === 'super_admin' || user.role === 'science_editor';
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');
  const url = useListUrl('yonlendirme', []);
  const top = useRef<HTMLDivElement>(null);
  const list = useQuery({
    queryKey: [...cmsKeys.redirects, url.query],
    queryFn: () => cms<PageOf<Redirect>>('GET', `/cms/redirects?${url.query}`),
    placeholderData: keepPreviousData,
    enabled: allowed,
  });
  const sitemap = useQuery({
    queryKey: cmsKeys.sitemap,
    queryFn: () => cms<SitemapStatus>('GET', '/cms/sitemap'),
    enabled: allowed,
  });
  const fail = (err: unknown) => {
    setMsg(errorText(err, t));
  };
  const add = useMutation({
    mutationFn: () => cms<Redirect>('POST', '/cms/redirects', { from, to, note: note || null }),
    onSuccess: (r) => {
      setMsg('');
      toast({ text: `${t('cms.seo.added')} ${r.from} → ${r.to}` });
      setFrom('');
      setTo('');
      setNote('');
      void qc.invalidateQueries({ queryKey: cmsKeys.redirects });
    },
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: (r: Redirect) => cms('DELETE', `/cms/redirects/${String(r.id)}`),
    onSuccess: (_, r) => {
      toast({
        text: t('cms.seo.removed'),
        undo: async () => {
          await cms('POST', '/cms/redirects', { from: r.from, to: r.to, note: r.note });
          await qc.invalidateQueries({ queryKey: cmsKeys.redirects });
          return `${t('cms.seo.added')} ${r.from} → ${r.to}`;
        },
      });
      void qc.invalidateQueries({ queryKey: cmsKeys.redirects });
    },
    onError: fail,
  });
  const rebuild = useMutation({
    mutationFn: () => cms<SitemapStatus>('POST', '/cms/sitemap/rebuild'),
    onSuccess: (s) => {
      qc.setQueryData(cmsKeys.sitemap, s);
      toast({ text: t('cms.seo.rebuilt') });
    },
    onError: fail,
  });
  if (!allowed) return <p className="note">{t('cms.noAccess')}</p>;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate();
  };
  const items = list.data?.items ?? [];
  const card = (label: string, n: number | undefined, note: string, tone = '') => (
    <li className="cms-side-card">
      <span>{label}</span>
      <b>{n === undefined ? '…' : num(n)}</b>
      <small className={tone}>{note}</small>
    </li>
  );
  return (
    <>
      <div className="cms-site-head">
        <h1 className="cms-title">{t('cms.nav.seo')}</h1>
        <div className="cms-moves">
          <ExportMenu list="yonlendirme" total={list.data?.total} />
          <a className="cms-btn" href="/sitemap.xml" target="_blank" rel="noopener">sitemap.xml<Icon of={ArrowUpRight} size={16} side="after" /></a>
          <button type="button" className="cms-btn" disabled={rebuild.isPending} onClick={() => { rebuild.mutate(); }}>{t('cms.seo.rebuild')}</button>
        </div>
      </div>
      <QueryError error={list.error ?? sitemap.error} />
      <ul className="cms-seo-cards">
        {card(t('cms.seo.map'), sitemap.data?.urls, sitemap.data ? `${t('cms.seo.updated')}: ${ago(sitemap.data.builtAt, new Date()).text}` : '', 'ok')}
        {card(t('cms.seo.auto'), sitemap.data?.auto, t('cms.seo.autoNote'), 'warn')}
        {card(t('cms.seo.redirectsShort'), list.data?.total, t('cms.seo.bySlug'))}
      </ul>
      {(items.length > 0 || list.isPending) && (
        <div ref={top} aria-busy={list.isPending || list.isPlaceholderData} className="cms-side-card cms-team cms-sticky" tabIndex={0} role="region" aria-label={t('cms.seo.redirects')}>
          <table>
            <thead>
              <tr>
                <th scope="col">{t('cms.seo.from')}</th>
                <th scope="col">{t('cms.seo.to')}</th>
                <th scope="col">{t('cms.seo.reason')}</th>
                <th scope="col">{t('cms.seo.who')}</th>
                <th scope="col"><span className="sr-only">{t('cms.col.actions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {list.isPending && <SkeletonRows cols={5} rows={4} />}
              {items.map((r) => (
                <tr key={r.id}>
                  <td><code>{r.from}</code></td>
                  <td><code>{r.to}</code></td>
                  <td>{r.note?.startsWith('slug: ') ? t('cms.seo.slugChanged') : r.note}</td>
                  <td>{personName(r.actorEmail)} · <time dateTime={r.createdAt} title={when(r.createdAt)}>{ago(r.createdAt, new Date()).text}</time></td>
                  <td>
                    <button type="button" className="cms-btn plain" aria-label={`${t('cms.seo.remove')}: ${r.from}`} disabled={remove.isPending} onClick={() => { remove.mutate(r); }}><Icon of={X} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={url.page} size={url.size} total={list.data?.total} onPage={url.setPage} onSize={url.setSize} top={top} settled={list.isSuccess && !list.isPlaceholderData} />
      <form className="cms-side-card form cms-seo-form" onSubmit={submit}>
        <h2>{t('cms.seo.new')}</h2>
        <div className="cms-two">
          <label>
            {t('cms.seo.from')}
            <input required value={from} placeholder="/kohne" onChange={(e) => { setFrom(e.target.value); }} />
          </label>
          <label>
            {t('cms.seo.to')}
            <input required value={to} placeholder="/yeni" onChange={(e) => { setTo(e.target.value); }} />
          </label>
        </div>
        <label>
          {t('cms.seo.reason')}
          <input value={note} maxLength={300} onChange={(e) => { setNote(e.target.value); }} />
        </label>
        {msg && <p className="err" role="alert">{msg}</p>}
        <button className="cms-btn dark" disabled={add.isPending}>{t('cms.seo.add')}</button>
        <p className="muted">{t('cms.seo.redirectsNote')}</p>
      </form>
    </>
  );
}
