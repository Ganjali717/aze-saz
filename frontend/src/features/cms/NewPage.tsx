import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { paths } from '../../app/paths';
import { FileDrop, type FileEntry } from '../../components/ui/FileDrop';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys, type Principal } from './api';
import { errorText } from './errors';
import { useLabel } from './msg';
import { canEdit, type Kind } from './model';
import { sendMedia } from './partsUpload';
import { UnfinishedUploads } from './UnfinishedUploads';
import { MEDIA_ACCEPT, MEDIA_MAX } from './upload';

// The cards of mockup A02 in its order, then the two types it leaves out.
const CARDS: readonly { kind: Kind; tone?: 'teal' | 'gold' | 'dark' | 'sand' }[] = [
  { kind: 'ashiq', tone: 'teal' },
  { kind: 'hava', tone: 'gold' },
  { kind: 'poem' },
  { kind: 'publication' },
  { kind: 'media', tone: 'dark' },
  { kind: 'news' },
  { kind: 'place', tone: 'sand' },
  { kind: 'lesson' },
  { kind: 'page' },
  { kind: 'instrument' },
  { kind: 'glossary' },
  { kind: 'notation' },
  { kind: 'archive' },
  { kind: 'source' },
];

interface Sent extends FileEntry {
  itemId?: string;
}

// «Nə əlavə edirik?»: choose a type, or drop files and get a draft for
// each. Files go one after another; a failed one does not stop the rest.
export function NewPage({ user }: { user: Principal }) {
  const { t } = useI18n();
  const lbl = useLabel();
  const qc = useQueryClient();
  const { hash } = useLocation();
  const drop = useRef<HTMLElement>(null);
  const [files, setFiles] = useState<Sent[]>([]);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const aborts = useRef(new Map<string, AbortController>());
  const count = useRef(0);
  const change = (id: string, x: Partial<Sent>) => { setFiles((list) => list.map((f) => (f.id === id ? { ...f, ...x } : f))); };

  useEffect(() => {
    if (hash !== '#fayl') return;
    drop.current?.scrollIntoView({ block: 'center' });
    drop.current?.querySelector('input')?.focus();
  }, [hash]);
  // Leaving the page stops what is still being sent.
  useEffect(() => {
    const running = aborts.current;
    return () => { running.forEach((a) => { a.abort(); }); };
  }, []);
  // The server's processing, until every file is ready or failed.
  const checking = files.filter((f) => f.status === 'checking' && f.itemId).map((f) => `${f.id} ${f.itemId ?? ''}`).join('\n');
  useEffect(() => {
    if (!checking) return;
    const timer = window.setInterval(() => {
      for (const line of checking.split('\n')) {
        const [id = '', item = ''] = line.split(' ');
        cms<{ job?: { status: string; error?: string } }>('GET', `/cms/media/${encodeURIComponent(item)}/job`).then(
          ({ job }) => {
            if (job?.status === 'ready') change(id, { status: 'ready' });
            if (job?.status === 'failed') change(id, { status: 'error', error: job.error ? lbl(`cms.jobError.${job.error}`, t('cms.new.failed')) : t('cms.new.failed') });
          },
          () => undefined,
        );
      }
    }, 3000);
    return () => { window.clearInterval(timer); };
  }, [checking, t, lbl]);

  const add = (chosen: File[]) => {
    const entries = chosen.map((file) => {
      count.current += 1;
      const id = `f${String(count.current)}`;
      aborts.current.set(id, new AbortController());
      return { file, entry: { id, name: file.name, size: file.size, type: file.type, status: 'uploading', progress: 0 } satisfies Sent };
    });
    setFiles((list) => [...list, ...entries.map((x) => x.entry)]);
    for (const { file, entry } of entries) {
      queue.current = queue.current.then(async () => {
        const signal = aborts.current.get(entry.id)?.signal;
        if (signal?.aborted) return;
        try {
          const doc = await sendMedia(file, undefined, (progress) => { change(entry.id, { progress }); }, signal);
          change(entry.id, { status: 'checking', itemId: doc.id, href: `${paths.cms()}/material/media/${encodeURIComponent(doc.id)}` });
          void qc.invalidateQueries({ queryKey: ['cms', 'items'] });
        } catch (e) {
          if (!(e instanceof DOMException)) change(entry.id, { status: 'error', error: errorText(e, t) });
        } finally {
          void qc.invalidateQueries({ queryKey: cmsKeys.uploads });
        }
      });
    }
  };
  const made = files.filter((f) => f.itemId).length;
  return (
    <>
      <div className="cms-page-head">
        <div>
          <p>
            <Link to={`${paths.cms()}/material`}>{t('cms.nav.material')}</Link> / {t('cms.new.crumb')}
          </p>
          <h1 className="cms-title">{t('cms.new.title')}</h1>
        </div>
      </div>
      <div className="cms-cards">
        {CARDS.filter((c) => canEdit(user.role, c.kind)).map(({ kind, tone }) => (
          <Link key={kind} to={`${paths.cms()}/yeni/${kind}`} className={tone ? `cms-card ${tone}` : 'cms-card'}>
            <span>{t(`cms.new.hint.${kind}`)}</span>
            <b>{t(`cms.kind.${kind}`)}</b>
          </Link>
        ))}
      </div>
      {canEdit(user.role, 'media') && (
        <section ref={drop} className="cms-drop" aria-labelledby="cms-drop-title">
          <h2 id="cms-drop-title">{t('cms.new.drop')}</h2>
          <p>{t('cms.new.dropNote')}</p>
          <UnfinishedUploads busy={files.some((f) => f.status === 'uploading')} />
          <FileDrop
            accept={MEDIA_ACCEPT}
            types={t('cms.media.types')}
            maxSize={MEDIA_MAX}
            multiple
            files={files}
            onFiles={add}
            onRemove={(id) => {
              aborts.current.get(id)?.abort('cancel');
              setFiles((list) => list.filter((f) => f.id !== id));
            }}
          />
          {made > 0 && (
            <p role="status">
              {t('cms.new.made').replace('{n}', String(made))} <Link to={`${paths.cms()}/material?kind=media&workflow=draft`}>{t('cms.new.open')}</Link>
            </p>
          )}
        </section>
      )}
    </>
  );
}
