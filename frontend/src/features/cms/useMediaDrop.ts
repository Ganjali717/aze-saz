import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { paths } from '../../app/paths';
import type { FileEntry } from '../../components/ui/FileDrop';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys } from './api';
import { errorText } from './errors';
import { useLabel } from './msg';
import { sendMedia } from './partsUpload';

interface Sent extends FileEntry {
  itemId?: string;
}

// Files dropped into the CMS: a media draft for each. They go one after
// another; a failed one does not stop the rest.
export function useMediaDrop() {
  const { t } = useI18n();
  const lbl = useLabel();
  const qc = useQueryClient();
  const [files, setFiles] = useState<Sent[]>([]);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const aborts = useRef(new Map<string, AbortController>());
  const count = useRef(0);
  const change = (id: string, x: Partial<Sent>) => { setFiles((list) => list.map((f) => (f.id === id ? { ...f, ...x } : f))); };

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

  const add = (chosen: File[], onSent?: () => void) => {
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
          onSent?.();
        } catch (e) {
          if (!(e instanceof DOMException)) change(entry.id, { status: 'error', error: errorText(e, t) });
        } finally {
          void qc.invalidateQueries({ queryKey: cmsKeys.uploads });
        }
      });
    }
  };
  const remove = (id: string) => {
    aborts.current.get(id)?.abort('cancel');
    setFiles((list) => list.filter((f) => f.id !== id));
  };
  return { files, add, remove };
}
