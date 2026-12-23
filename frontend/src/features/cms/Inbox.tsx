import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useI18n } from '../../i18n/context';
import { QueryError } from './QueryError';
import { useLabel } from './msg';
import { cms, cmsKeys, type Principal, type Submission } from './api';
import { SUBMISSION_STATUSES } from './model';
import { when } from './hello';

// «Moderasiya»: public form entries (yeni / baxılır / qəbul / rədd). Entries
// are shown as plain text; nothing from them is ever rendered as HTML.
export function Inbox({ user }: { user: Principal }) {
  const { t } = useI18n();
  const lbl = useLabel();
  const qc = useQueryClient();
  const [form, setForm] = useState('');
  const [status, setStatus] = useState('yeni');
  const allowed = user.role !== 'media_archivist';
  const q = useQuery({
    queryKey: cmsKeys.submissions(form, status),
    queryFn: () => cms<{ items: Submission[] }>('GET', `/cms/submissions?form=${form}&status=${status}`),
    enabled: allowed,
  });
  if (!allowed) return <p className="note">{t('cms.noAccess')}</p>;
  const setTo = async (s: Submission, to: string) => {
    await cms('PUT', `/cms/submissions/${s.id}`, { status: to });
    await qc.invalidateQueries({ queryKey: ['cms', 'submissions'] });
  };
  return (
    <>
      <QueryError error={q.error} />
      <div className="cms-filters">
        <label>
          {t('cms.inbox.form')}
          <select className="sel" value={form} onChange={(e) => { setForm(e.target.value); }}>
            <option value="">{t('cms.filter.all')}</option>
            <option value="material">{t('top.submit')}</option>
            <option value="contact">{t('top.contact')}</option>
          </select>
        </label>
        <label>
          {t('cms.filter.workflow')}
          <select className="sel" value={status} onChange={(e) => { setStatus(e.target.value); }}>
            <option value="">{t('cms.filter.all')}</option>
            {SUBMISSION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {lbl(`cms.inbox.${s}`, s)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {q.data?.items.map((s) => (
        <article key={s.id} className="panel cms-sub">
          <header className="cms-bar">
            <div>
              <span className="badge">{s.form === 'material' ? t('top.submit') : t('top.contact')}</span> <b>{s.subject || s.materialType || '—'}</b>
              <br />
              <small className="muted">
                {s.name} · {s.email} · {when(s.createdAt)}
              </small>
            </div>
            <label>
              <span className="sr-only">{t('cms.filter.workflow')}</span>
              <select className="sel" value={s.status} onChange={(e) => void setTo(s, e.target.value)}>
                {SUBMISSION_STATUSES.map((x) => (
                  <option key={x} value={x}>
                    {lbl(`cms.inbox.${x}`, x)}
                  </option>
                ))}
              </select>
            </label>
          </header>
          {s.materialType && (
            <p>
              <b>{t('form.type')}:</b> {s.materialType}
            </p>
          )}
          <p className="cms-msg">{s.message}</p>
        </article>
      ))}
      {q.isSuccess && q.data.items.length === 0 && <p className="muted">{t('cms.inbox.empty')}</p>}
      <div className="note">{t('cms.inbox.note')}</div>
    </>
  );
}
