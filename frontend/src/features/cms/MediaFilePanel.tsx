import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { FileDrop, type FileEntry } from '../../components/ui/FileDrop';
import { useI18n } from '../../i18n/context';
import { useLabel } from './msg';
import { cms, cmsKeys, type Principal } from './api';
import { errorText } from './errors';
import { sendMedia } from './partsUpload';
import { UnfinishedUploads } from './UnfinishedUploads';
import { MEDIA_ACCEPT, MEDIA_MAX } from './upload';

interface JobView {
  job?: { status: string; error?: string; originalName?: string; updatedAt: string; scan?: string };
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
  const q = useQuery({
    queryKey: ['cms', 'media-job', id],
    queryFn: () => cms<JobView>('GET', `/cms/media/${encodeURIComponent(id)}/job`),
    refetchInterval: (query) => (query.state.data?.job && ['queued', 'processing'].includes(query.state.data.job.status) ? 3000 : query.state.data?.job?.status === 'scanning' ? 30000 : false),
  });
  // The file being sent; after that the server's own status takes over.
  const [sent, setSent] = useState<FileEntry | null>(null);
  const abort = useRef<AbortController | null>(null);
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setMsg(null);
    const entry: FileEntry = { id: file.name, name: file.name, size: file.size, type: file.type, status: 'uploading', progress: 0 };
    setSent(entry);
    abort.current = new AbortController();
    try {
      await sendMedia(file, id, (progress) => { setSent({ ...entry, progress }); }, abort.current.signal);
      // The new job first: the old one may still say «ready».
      await qc.invalidateQueries({ queryKey: ['cms', 'media-job', id] });
      setSent({ ...entry, status: 'checking' });
    } catch (err) {
      setSent(err instanceof DOMException ? null : { ...entry, status: 'error', error: errorText(err, t) });
    } finally {
      void qc.invalidateQueries({ queryKey: cmsKeys.uploads });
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
  const shown: FileEntry | null =
    sent?.status === 'checking' && job?.status === 'ready' ? { ...sent, status: 'ready' } : sent?.status === 'checking' && job?.status === 'failed' ? { ...sent, status: 'error' } : sent;
  const mayRestricted = user.role !== 'content_editor' && (job?.scan !== 'too_large' || user.role === 'super_admin');
  return (
    <div className="panel">
      <h3>{t('cms.media.file')}</h3>
      {job && (
        <p className={job.status === 'failed' ? 'note pom' : 'note'}>
          {t('cms.media.status')}: <b>{lbl(`cms.job.${job.status}`, job.status)}</b>
          {job.originalName ? ` · ${job.originalName}` : ''}
          {job.error ? ` — ${lbl(`cms.jobError.${job.error}`, job.error)}` : ''}
        </p>
      )}
      {job?.scan === 'too_large' && <p className="note">{t('cms.media.unscanned')}</p>}
      {files.length > 0 && (
        <ul className="cms-files">
          {files.map((f) => (
            <li key={f.Role + f.Variant}>
              <code>{f.Role}</code> {f.Variant} · {f.Mime} · {Math.round(f.Bytes / 1024)} KB · {f.Bucket}
            </li>
          ))}
        </ul>
      )}
      <UnfinishedUploads mediaId={id} busy={sent?.status === 'uploading'} />
      <FileDrop
        accept={MEDIA_ACCEPT}
        types={t('cms.media.types')}
        maxSize={MEDIA_MAX}
        disabled={sent?.status === 'uploading'}
        files={shown ? [shown] : []}
        onFiles={(fs) => void upload(fs[0])}
        onRemove={() => {
          abort.current?.abort('cancel');
          setSent(null);
        }}
      />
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
