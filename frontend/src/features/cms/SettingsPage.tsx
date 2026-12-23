import { SiteSettingsForm } from './SiteSettingsForm';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useI18n } from '../../i18n/context';
import { QueryError } from './QueryError';
import { cms, cmsKeys, type Featured, type Principal } from './api';
import { canPublish } from './model';
import { errorText } from './errors';
import { useToast } from './toastContext';

// «Ayarlar»: the home page selection (featured ashiqs, havas, hava of the
// week). Order is the order of the lists; ↑/↓ move an entry.
export function SettingsPage({ user }: { user: Principal }) {
  const { t } = useI18n();
  const q = useQuery({ queryKey: cmsKeys.featured, queryFn: () => cms<Featured>('GET', '/cms/featured') });
  if (q.isError) return <QueryError error={q.error} />;
  if (!q.data) return <p role="status">{t('page.loading')}</p>;
  return (
    <>
      {user.role === 'super_admin' && <SiteSettingsForm />}
      <FeaturedForm initial={q.data} editable={canPublish(user.role)} />
    </>
  );
}

function FeaturedForm({ initial, editable }: { initial: Featured; editable: boolean }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [f, setF] = useState<Featured>(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const toast = useToast();
  const save = async () => {
    setMsg(null);
    try {
      await cms('PUT', '/cms/featured', f);
      await qc.invalidateQueries({ queryKey: cmsKeys.featured });
      toast({ text: t('cms.saved') });
    } catch (e) {
      setMsg({ ok: false, text: errorText(e, t) });
    }
  };
  return (
    <div className="panel form">
      <h2>{t('cms.featured.title')}</h2>
      {!editable && <p className="note">{t('cms.readOnly')}</p>}
      <IdList label={t('cms.featured.ashiqs')} ids={f.ashiqIds} editable={editable} onChange={(ids) => { setF({ ...f, ashiqIds: ids }); }} />
      <IdList label={t('cms.featured.havas')} ids={f.havaIds} editable={editable} onChange={(ids) => { setF({ ...f, havaIds: ids }); }} />
      <label>
        {t('cms.featured.week')}
        <input
          value={f.havaOfWeek?.havaId ?? ''}
          disabled={!editable}
          onChange={(e) => { setF({ ...f, havaOfWeek: e.target.value ? { havaId: e.target.value, from: f.havaOfWeek?.from ?? null, to: f.havaOfWeek?.to ?? null } : null }); }}
        />
      </label>
      {msg && <p className={msg.ok ? 'note' : 'note pom'}>{msg.text}</p>}
      {editable && (
        <button type="button" className="btn" onClick={() => void save()}>
          {t('cms.save')}
        </button>
      )}
    </div>
  );
}

function IdList({ label, ids, editable, onChange }: { label: string; ids: string[]; editable: boolean; onChange: (ids: string[]) => void }) {
  const { t } = useI18n();
  const [add, setAdd] = useState('');
  const move = (i: number, d: number) => {
    const next = [...ids];
    const [x] = next.splice(i, 1);
    if (x === undefined) return;
    next.splice(i + d, 0, x);
    onChange(next);
  };
  return (
    <fieldset>
      <legend>{label}</legend>
      <ol className="cms-order">
        {ids.map((id, i) => (
          <li key={id}>
            <code>{id}</code>
            {editable && (
              <span>
                <button type="button" className="btn light sm" disabled={i === 0} aria-label={t('cms.up')} onClick={() => { move(i, -1); }}>
                  ↑
                </button>
                <button type="button" className="btn light sm" disabled={i === ids.length - 1} aria-label={t('cms.down')} onClick={() => { move(i, 1); }}>
                  ↓
                </button>
                <button type="button" className="btn light sm" onClick={() => { onChange(ids.filter((x) => x !== id)); }}>
                  {t('cms.remove')}
                </button>
              </span>
            )}
          </li>
        ))}
      </ol>
      {editable && (
        <div className="cms-rel">
          <input aria-label={label} value={add} placeholder="id" onChange={(e) => { setAdd(e.target.value.trim()); }} />
          <button
            type="button"
            className="btn light sm"
            disabled={!add || ids.includes(add)}
            onClick={() => {
              onChange([...ids, add]);
              setAdd('');
            }}
          >
            {t('cms.add')}
          </button>
        </div>
      )}
    </fieldset>
  );
}
