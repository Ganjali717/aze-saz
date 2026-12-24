import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useI18n } from '../../i18n/context';
import { QueryError } from './QueryError';
import { cms, cmsKeys, type ItemDoc, type Principal } from './api';
import { useLabel } from './msg';
import { ago, daysLeft, personName, when } from './hello';
import { errorText } from './errors';
import { ExportMenu } from './ExportMenu';
import { Pagination, SkeletonRows } from './Pagination';
import { useListUrl, type PageOf } from './paging';
import { useToast } from './toastContext';

interface TrashEntry {
  kind: string;
  id: string;
  title: string;
  actorEmail: string;
  deletedAt: string;
}

// Zibil qutusu: deleted items. Restore brings one back as a draft with its
// relations; only a super admin removes it for good.
export function TrashPage({ user }: { user: Principal }) {
  const { t } = useI18n();
  const lbl = useLabel();
  const qc = useQueryClient();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const allowed = user.role === 'super_admin' || user.role === 'science_editor';
  const url = useListUrl('zibil', []);
  const top = useRef<HTMLDivElement>(null);
  const q = useQuery({
    queryKey: [...cmsKeys.trash, url.query],
    queryFn: () => cms<PageOf<TrashEntry>>('GET', `/cms/trash?${url.query}`),
    placeholderData: keepPreviousData,
    enabled: allowed,
  });
  const toast = useToast();
  const act = useMutation({
    mutationFn: async ({ e, purge }: { e: TrashEntry; purge: boolean }) =>
      purge
        ? cms('DELETE', `/cms/trash/${e.kind}/${encodeURIComponent(e.id)}`)
        : cms<ItemDoc>('POST', `/cms/trash/${e.kind}/${encodeURIComponent(e.id)}/restore`),
    onSuccess: (_d, { e, purge }) => {
      setMsg(null);
      toast({
        text: purge ? t('cms.trash.purged') : `${t('cms.trash.restored')} ${e.title}`,
        undo: purge ? undefined : async () => {
          await cms('DELETE', `/cms/items/${e.kind}/${encodeURIComponent(e.id)}`);
          await qc.invalidateQueries({ queryKey: ['cms'] });
          return t('cms.deleted');
        },
      });
      void qc.invalidateQueries({ queryKey: ['cms'] });
    },
    onError: (err) => { setMsg({ ok: false, text: errorText(err, t) }); },
  });
  const [asked, setAsked] = useState<TrashEntry | null>(null);
  if (!allowed) return <p className="note">{t('cms.noAccess')}</p>;
  const items = q.data?.items ?? [];
  return (
    <>
      <div className="cms-site-head">
        <div>
          <p>{t('cms.trash.days30')}</p>
          <h1 className="cms-title">{t('cms.nav.trash')}</h1>
        </div>
        <ExportMenu list="zibil" total={q.data?.total} />
        {msg && <p className="cms-site-msg" role="alert">{msg.text}</p>}
        {asked && (
          <p className="cms-site-msg" role="alert">
            «{asked.title}»: {t('cms.trash.confirmPurge')}{' '}
            <button type="button" autoFocus className="cms-btn primary" onClick={() => { act.mutate({ e: asked, purge: true }); setAsked(null); }}>{t('cms.yes')}</button>{' '}
            <button type="button" className="cms-btn" onClick={() => { setAsked(null); }}>{t('cms.cancel')}</button>
          </p>
        )}
      </div>
      <QueryError error={q.error} />
      {q.data?.total === 0 && <p className="cms-side-card muted">{t('cms.trash.empty')}</p>}
      {(items.length > 0 || q.isPending) && (
        <div ref={top} aria-busy={q.isPending || q.isPlaceholderData} className="cms-side-card cms-team cms-sticky" tabIndex={0} role="region" aria-label={t('cms.nav.trash')}>
          <table>
            <thead>
              <tr>
                <th scope="col">{t('cms.col.material')}</th>
                <th scope="col">{t('cms.col.type')}</th>
                <th scope="col">{t('cms.trash.who')}</th>
                <th scope="col">{t('cms.trash.when')}</th>
                <th scope="col"><span className="sr-only">{t('cms.col.actions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {q.isPending && <SkeletonRows cols={5} />}
              {items.map((e) => (
                <tr key={e.kind + e.id}>
                  <td><b>{e.title}</b></td>
                  <td>{lbl(`cms.kind.${e.kind}`, e.kind)}</td>
                  <td>{e.actorEmail === user.email ? t('cms.list.you') : personName(e.actorEmail)}</td>
                  <td>
                    <time dateTime={e.deletedAt} title={when(e.deletedAt)}>{ago(e.deletedAt, new Date()).text}</time>
                    <small className="cms-left">{t('cms.trash.left').replace('{n}', String(daysLeft(e.deletedAt, new Date())))}</small>
                  </td>
                  <td>
                    <span className="cms-moves">
                      <button type="button" className="cms-btn" aria-label={`${t('cms.trash.restore')}: ${e.title}`} disabled={act.isPending} onClick={() => { act.mutate({ e, purge: false }); }}>{t('cms.trash.restore')}</button>
                      {user.role === 'super_admin' && <button type="button" className="cms-btn plain" aria-label={`${t('cms.trash.purge')}: ${e.title}`} disabled={act.isPending} onClick={() => { setAsked(e); }}>{t('cms.trash.purge')}</button>}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={url.page} size={url.size} total={q.data?.total} onPage={url.setPage} onSize={url.setSize} top={top} settled={q.isSuccess && !q.isPlaceholderData} />
      <p className="note">{t('cms.trash.note')}</p>
    </>
  );
}
