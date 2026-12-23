import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { QueryError } from './QueryError';
import { cms, cmsKeys, type ItemDoc, type Principal } from './api';
import { useLabel } from './msg';
import { when } from './hello';
import { errorText } from './errors';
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
  const q = useQuery({
    queryKey: cmsKeys.trash,
    queryFn: () => cms<{ items: TrashEntry[] }>('GET', '/cms/trash'),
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
  if (!allowed) return <p className="note">{t('cms.noAccess')}</p>;
  const items = q.data?.items ?? [];
  return (
    <section className="panel">
      <QueryError error={q.error} />
      <p className="muted">{t('cms.trash.note')}</p>
      {msg && (
        <p className={msg.ok ? 'ok' : 'err'} role={msg.ok ? 'status' : 'alert'}>
          {msg.text}
        </p>
      )}
      {items.length === 0 && !q.isLoading && <p className="muted">{t('cms.trash.empty')}</p>}
      {items.length > 0 && (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('cms.nav.trash')}>
          <table className="t">
            <thead>
              <tr>
                <th scope="col">{t('cms.col.material')}</th>
                <th scope="col">{t('cms.col.type')}</th>
                <th scope="col">{t('cms.trash.when')}</th>
                <th scope="col">{t('cms.trash.who')}</th>
                <th scope="col">
                  {t('cms.col.actions')}
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((e) => (
                <tr key={e.kind + e.id}>
                  <td>
                    <b>{e.title}</b>
                  </td>
                  <td>{lbl(`cms.kind.${e.kind}`, e.kind)}</td>
                  <td>{when(e.deletedAt)}</td>
                  <td>{e.actorEmail}</td>
                  <td className="cms-row-actions">
                    <button
                      type="button"
                      className="btn light sm"
                      disabled={act.isPending}
                      onClick={() => { act.mutate({ e, purge: false }); }}
                    >
                      {t('cms.trash.restore')}
                    </button>
                    {user.role === 'super_admin' && (
                      <button
                        type="button"
                        className="btn light sm cms-danger"
                        disabled={act.isPending}
                        onClick={() => {
                          if (window.confirm(t('cms.trash.confirmPurge'))) act.mutate({ e, purge: true });
                        }}
                      >
                        {t('cms.trash.purge')}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p>
        <Link to={`${paths.cms()}/material`}>← {t('cms.nav.material')}</Link>
      </p>
    </section>
  );
}
