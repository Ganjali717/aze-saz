import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { useI18n } from '../../i18n/context';
import { QueryError } from './QueryError';
import { cms, cmsKeys, type Principal } from './api';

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
}

// SEO: the 301 redirect manager and the sitemap. Slug changes add their
// redirects by themselves; here editors add moves of old site addresses.
export function SeoPage({ user }: { user: Principal }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const allowed = user.role === 'super_admin' || user.role === 'science_editor';
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const list = useQuery({
    queryKey: cmsKeys.redirects,
    queryFn: () => cms<{ items: Redirect[] }>('GET', '/cms/redirects'),
    enabled: allowed,
  });
  const sitemap = useQuery({
    queryKey: cmsKeys.sitemap,
    queryFn: () => cms<SitemapStatus>('GET', '/cms/sitemap'),
    enabled: allowed,
  });
  const fail = (err: unknown) => {
    setMsg({ ok: false, text: err instanceof ApiError ? err.message : String(err) });
  };
  const add = useMutation({
    mutationFn: () => cms<Redirect>('POST', '/cms/redirects', { from, to, note: note || null }),
    onSuccess: (r) => {
      setMsg({ ok: true, text: `${t('cms.seo.added')} ${r.from} → ${r.to}` });
      setFrom('');
      setTo('');
      setNote('');
      void qc.invalidateQueries({ queryKey: cmsKeys.redirects });
    },
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: (id: number) => cms('DELETE', `/cms/redirects/${id}`),
    onSuccess: () => {
      setMsg({ ok: true, text: t('cms.seo.removed') });
      void qc.invalidateQueries({ queryKey: cmsKeys.redirects });
    },
    onError: fail,
  });
  const rebuild = useMutation({
    mutationFn: () => cms<SitemapStatus>('POST', '/cms/sitemap/rebuild'),
    onSuccess: (s) => {
      qc.setQueryData(cmsKeys.sitemap, s);
      setMsg({ ok: true, text: t('cms.seo.rebuilt') });
    },
    onError: fail,
  });
  if (!allowed) return <p className="note">{t('cms.noAccess')}</p>;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate();
  };
  const items = list.data?.items ?? [];
  return (
    <section className="panel">
      <QueryError error={list.error ?? sitemap.error} />
      {msg && (
        <p className={msg.ok ? 'ok' : 'err'} role={msg.ok ? 'status' : 'alert'}>
          {msg.text}
        </p>
      )}
      <h3>{t('cms.seo.sitemap')}</h3>
      {sitemap.data && (
        <p>
          {t('cms.seo.sitemapUrls')} <b>{sitemap.data.urls}</b> · {t('cms.seo.builtAt')} {new Date(sitemap.data.builtAt).toLocaleString('az')} ·{' '}
          <a href="/sitemap.xml" target="_blank" rel="noopener">
            sitemap.xml
          </a>
        </p>
      )}
      <button type="button" className="btn light sm" disabled={rebuild.isPending} onClick={() => { rebuild.mutate(); }}>
        {t('cms.seo.rebuild')}
      </button>

      <h3>{t('cms.seo.redirects')}</h3>
      <p className="muted">{t('cms.seo.redirectsNote')}</p>
      <form className="cms-redirect-form" onSubmit={submit}>
        <label>
          {t('cms.seo.from')}
          <input required value={from} placeholder="/kohne/unvan" onChange={(e) => { setFrom(e.target.value); }} />
        </label>
        <label>
          {t('cms.seo.to')}
          <input required value={to} placeholder="/ashiq/…" onChange={(e) => { setTo(e.target.value); }} />
        </label>
        <label>
          {t('cms.seo.note')}
          <input value={note} maxLength={300} onChange={(e) => { setNote(e.target.value); }} />
        </label>
        <button type="submit" className="btn sm" disabled={add.isPending}>
          {t('cms.seo.add')}
        </button>
      </form>
      {items.length === 0 && !list.isLoading && <p className="muted">{t('cms.seo.none')}</p>}
      {items.length > 0 && (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('cms.seo.redirects')}>
          <table className="t">
            <thead>
              <tr>
                <th scope="col">{t('cms.seo.from')}</th>
                <th scope="col">{t('cms.seo.to')}</th>
                <th scope="col">{t('cms.seo.note')}</th>
                <th scope="col">{t('cms.seo.who')}</th>
                <th scope="col">{t('cms.col.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id}>
                  <td>
                    <code>{r.from}</code>
                  </td>
                  <td>
                    <code>{r.to}</code>
                  </td>
                  <td>{r.note}</td>
                  <td>
                    {r.actorEmail}
                    <br />
                    <span className="muted">{new Date(r.createdAt).toLocaleString('az')}</span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn light sm cms-danger"
                      disabled={remove.isPending}
                      onClick={() => {
                        if (window.confirm(t('cms.seo.confirmRemove'))) remove.mutate(r.id);
                      }}
                    >
                      {t('cms.seo.remove')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
