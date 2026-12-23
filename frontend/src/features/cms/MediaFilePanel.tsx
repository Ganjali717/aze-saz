import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ChangeEvent } from 'react';
import { ApiError } from '../../api/client';
import { useI18n } from '../../i18n/context';
import { useLabel } from './msg';
import { cms, csrfToken, type Principal } from './api';
import { errorText } from './errors';

interface JobView {
  job?: { status: string; error?: string; originalName?: string; updatedAt: string };
  files: { Role: string; Variant: string; Bucket: string; Mime: string; Bytes: number }[] | null;
}

// Media file of an item (M3.5): upload into the quarantine, processing
// status, the stored versions, and the 5-minute link to the master for
// roles that may see restricted material (audited).
export function MediaFilePanel({ id, user }: { id: string; user: Principal }) {
  const { t } = useI18n();
  const lbl = useLabel();
  const qc = useQueryClient();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: ['cms', 'media-job', id],
    queryFn: () => cms<JobView>('GET', `/cms/media/${encodeURIComponent(id)}/job`),
    refetchInterval: (query) => (query.state.data?.job && ['queued', 'processing'].includes(query.state.data.job.status) ? 3000 : query.state.data?.job?.status === 'scanning' ? 30000 : false),
  });
  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setMsg(null);
    const body = new FormData();
    body.append('file', file);
    try {
      const res = await fetch(`/api/v1/cms/media/${encodeURIComponent(id)}/file`, {
        method: 'POST',
        body,
        credentials: 'same-origin',
        headers: { 'X-CSRF-Token': csrfToken() },
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
        throw new ApiError(res.status, err.error?.code ?? 'unknown', err.error?.message ?? res.statusText);
      }
      setMsg({ ok: true, text: t('cms.media.queued') });
      await qc.invalidateQueries({ queryKey: ['cms', 'media-job', id] });
    } catch (err) {
      setMsg({ ok: false, text: errorText(err, t) });
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };
  const original = async () => {
    try {
      const r = await cms<{ url: string }>('GET', `/cms/media/${encodeURIComponent(id)}/original`);
      window.open(r.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setMsg({ ok: false, text: errorText(err, t) });
    }
  };
  const job = q.data?.job;
  const files = q.data?.files ?? [];
  const mayRestricted = user.role !== 'content_editor';
  return (
    <div className="panel">
      <h3>{t('cms.media.file')}</h3>
      {job && (
        <p className={job.status === 'failed' ? 'note pom' : 'note'}>
          {t('cms.media.status')}: <b>{lbl(`cms.job.${job.status}`, job.status)}</b>
          {job.originalName ? ` · ${job.originalName}` : ''}
          {job.error ? ` — ${job.error}` : ''}
        </p>
      )}
      {files.length > 0 && (
        <ul className="cms-files">
          {files.map((f) => (
            <li key={f.Role + f.Variant}>
              <code>{f.Role}</code> {f.Variant} · {f.Mime} · {Math.round(f.Bytes / 1024)} KB · {f.Bucket}
            </li>
          ))}
        </ul>
      )}
      <label className="btn light sm cms-upload">
        {busy ? t('page.loading') : t('cms.media.upload')}
        <input type="file" className="sr-only" accept="audio/*,video/*,image/jpeg,image/png,image/webp,application/pdf" disabled={busy} onChange={(e) => void upload(e)} />
      </label>
      <p className="muted cms-hint">{t('cms.media.hint')}</p>
      {mayRestricted && files.some((f) => f.Role === 'original') && (
        <button type="button" className="btn light sm" onClick={() => void original()}>
          {t('cms.media.original')}
        </button>
      )}
      {msg && <p className={msg.ok ? 'note' : 'note pom'}>{msg.text}</p>}
    </div>
  );
}
