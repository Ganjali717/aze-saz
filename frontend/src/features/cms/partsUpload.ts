import { ApiError } from '../../api/client';
import { cms, type ItemDoc } from './api';
import { uploadFile } from './upload';

// Cloudflare refuses request bodies over 100 MB. Larger files go in parts
// straight to the quarantine bucket (backend internal/uploads); the API only
// hands out the part URLs and checks the result.
export const DIRECT_MAX = 90e6;
const AT_ONCE = 3;
const TRIES = 6;
const FIRST_WAIT = 1_000;

export interface Upload {
  id: string;
  mediaId?: string;
  name: string;
  size: number;
  modified: number;
  partSize: number;
  parts: number;
  done: number[];
}

/** Where part n (from 1) lies in the file. */
export function partRange(u: Pick<Upload, 'size' | 'partSize'>, n: number): [number, number] {
  return [(n - 1) * u.partSize, Math.min(n * u.partSize, u.size)];
}

/** The unfinished upload of this very file, for the same item. */
export function sameFile(list: readonly Upload[], file: Pick<File, 'name' | 'size' | 'lastModified'>, mediaId?: string): Upload | undefined {
  return list.find((u) => u.name === file.name && u.size === file.size && u.modified === file.lastModified && u.mediaId === mediaId);
}

class PartError extends Error {
  constructor(readonly status: number) {
    super(`part: ${String(status)}`);
  }
}

const aborted = () => new DOMException('aborted', 'AbortError');

function putPart(url: string, body: Blob, onLoaded: (bytes: number) => void, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(aborted());
      return;
    }
    const x = new XMLHttpRequest();
    const stop = () => { x.abort(); };
    signal?.addEventListener('abort', stop);
    x.open('PUT', url);
    x.upload.onprogress = (e) => { onLoaded(e.loaded); };
    x.onload = () => {
      if (x.status < 300) resolve();
      else reject(new PartError(x.status));
    };
    x.onerror = () => { reject(new TypeError('network')); };
    x.onabort = () => { reject(aborted()); };
    x.onloadend = () => signal?.removeEventListener('abort', stop);
    x.send(body);
  });
}

// Waits, without a connection until it is back.
function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const end = (f: () => void) => {
      clearTimeout(timer);
      window.removeEventListener('online', go);
      signal?.removeEventListener('abort', stop);
      f();
    };
    const go = () => { end(resolve); };
    const stop = () => { end(() => { reject(aborted()); }); };
    const timer = setTimeout(() => { if (navigator.onLine) go(); }, ms);
    window.addEventListener('online', go);
    signal?.addEventListener('abort', stop);
  });
}

// Uploads this page is sending now: a second file with the same name is not
// taken for a continuation of them.
const running = new Set<string>();

async function inParts(file: File, mediaId: string | undefined, onProgress: (percent: number) => void, signal?: AbortSignal): Promise<ItemDoc> {
  const { items } = await cms<{ items: Upload[] }>('GET', '/cms/uploads');
  const u = sameFile(items.filter((x) => !running.has(x.id)), file, mediaId)
    ?? (await cms<Upload>('POST', '/cms/uploads', { name: file.name, size: file.size, modified: file.lastModified, ...(mediaId && { mediaId }) }));
  const url = `/cms/uploads/${u.id}`;
  running.add(u.id);
  const sent = new Map<number, number>(u.done.map((n) => [n, partRange(u, n)[1] - partRange(u, n)[0]]));
  const show = () => { onProgress(([...sent.values()].reduce((a, b) => a + b, 0) / u.size) * 100); };
  const todo = Array.from({ length: u.parts }, (_, i) => i + 1).filter((n) => !u.done.includes(n));
  // One lane failing for good stops the others.
  const lanes = new AbortController();
  const stop = () => { lanes.abort(signal?.reason); };
  signal?.addEventListener('abort', stop);

  const send = async (n: number) => {
    const body = file.slice(...partRange(u, n));
    for (let attempt = 1; ; attempt++) {
      try {
        // A new URL each time: the old one may have expired meanwhile.
        const { urls } = await cms<{ urls: Record<string, string> }>('POST', `${url}/parts`, { parts: [n] });
        await putPart(urls[n] ?? '', body, (b) => { sent.set(n, b); show(); }, lanes.signal);
        sent.set(n, body.size);
        show();
        return;
      } catch (e) {
        sent.delete(n);
        const final = e instanceof DOMException || (e instanceof ApiError && e.status < 500 && e.status !== 429);
        if (final || attempt === TRIES) throw e;
        await pause(FIRST_WAIT * 2 ** (attempt - 1), lanes.signal);
      }
    }
  };
  try {
    show();
    if (signal?.aborted) throw aborted();
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let n = todo.shift(); n !== undefined; n = todo.shift()) await send(n);
    }));
    return await cms<ItemDoc>('POST', `${url}/complete`, {});
  } catch (e) {
    lanes.abort();
    // Taken out of the list by hand: nothing of it stays. Leaving the page
    // or a lost connection keeps the parts for the next try.
    if (signal?.aborted && signal.reason === 'cancel') await cms('DELETE', url).catch(() => undefined);
    throw e instanceof PartError ? new ApiError(e.status, 'internal', 'the store refused a part') : e;
  } finally {
    signal?.removeEventListener('abort', stop);
    running.delete(u.id);
  }
}

/** Sends a media file: for an item, or for a new draft. Large ones in parts;
 * where that is not set up, through the API as before. */
export async function sendMedia(file: File, mediaId: string | undefined, onProgress: (percent: number) => void, signal?: AbortSignal): Promise<{ id: string }> {
  if (file.size >= DIRECT_MAX) {
    try {
      return await inParts(file, mediaId, onProgress, signal);
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'uploads_unavailable') throw e;
    }
  }
  if (!mediaId) return uploadFile<ItemDoc>('/cms/media/drop', file, onProgress, signal);
  await uploadFile(`/cms/media/${encodeURIComponent(mediaId)}/file`, file, onProgress, signal);
  return { id: mediaId };
}
