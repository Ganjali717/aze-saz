import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { FileDrop, type FileEntry } from '../../components/ui/FileDrop';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys } from './api';
import { errorText } from './errors';
import { ItemPicker } from './ItemPicker';
import { sendMedia } from './partsUpload';
import { useTitles } from './useTitles';

const STATUS = { queued: 'cms.pdf.checking', processing: 'cms.pdf.checking', scanning: 'cms.pdf.checking', ready: 'cms.pdf.ready', failed: 'cms.pdf.failed' } as const;

/** The full text of a publication: a PDF of the library or a new file. Its
 * rights are those of the publication; the server decides who reads it. */
export function PdfField({ label, value, onChange }: { label: string; value: unknown; onChange: (v: string | null) => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const id = typeof value === 'string' && value ? value : '';
  const title = useTitles(id ? [`media:${id}`] : []);
  const [choosing, setChoosing] = useState(false);
  const [sent, setSent] = useState<FileEntry | null>(null);
  const abort = useRef<AbortController | null>(null);
  const job = useQuery({
    queryKey: ['cms', 'media-job', id],
    queryFn: () => cms<{ job?: { status: string } }>('GET', `/cms/media/${encodeURIComponent(id)}/job`),
    enabled: id !== '',
    refetchInterval: (q) => (['queued', 'processing', 'scanning'].includes(q.state.data?.job?.status ?? '') ? 5000 : false),
  });
  const status = job.data?.job?.status ?? '';
  const upload = async (file: File | undefined) => {
    if (!file) return;
    const entry: FileEntry = { id: file.name, name: file.name, size: file.size, type: file.type, status: 'uploading', progress: 0 };
    setSent(entry);
    abort.current = new AbortController();
    try {
      const doc = await sendMedia(file, undefined, (progress) => { setSent({ ...entry, progress }); }, abort.current.signal);
      setSent(null);
      setChoosing(false);
      onChange(doc.id);
      void qc.invalidateQueries({ queryKey: ['cms', 'items'] });
    } catch (e) {
      setSent(e instanceof DOMException ? null : { ...entry, status: 'error', error: errorText(e, t) });
    } finally {
      void qc.invalidateQueries({ queryKey: cmsKeys.uploads });
    }
  };
  return (
    <fieldset className="cms-image">
      <legend>{label}</legend>
      {id && (
        <p role="status">
          <Link to={`${paths.cms()}/material/media/${encodeURIComponent(id)}`}>{title('media', id) ?? id}</Link>
          {status in STATUS && ` · ${t(STATUS[status as keyof typeof STATUS])}`}
        </p>
      )}
      <p className="muted">{t('cms.pdf.note')}</p>
      <div className="cms-image-acts">
        <button type="button" className="cms-btn" aria-expanded={choosing} onClick={() => { setChoosing(!choosing); }}>{t(id ? 'cms.image.replace' : 'cms.image.choose')}</button>
        {id && <button type="button" className="cms-btn" onClick={() => { onChange(null); }}>{t('cms.pdf.remove')}</button>}
      </div>
      {(choosing || !id) && (
        <FileDrop
          accept="application/pdf,.pdf"
          types="PDF"
          maxSize={100 * 2 ** 20}
          disabled={sent?.status === 'uploading'}
          files={sent ? [sent] : []}
          onFiles={(f) => void upload(f[0])}
          onRemove={() => { abort.current?.abort('cancel'); setSent(null); }}
        />
      )}
      {choosing && <ItemPicker kind="media" label={`${label}: ${t('cms.pick.find')}`} only={(x) => x.detail.mediaKind === 'document'} onPick={(x) => { onChange(x.id); setChoosing(false); }} />}
    </fieldset>
  );
}
