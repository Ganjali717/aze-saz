import { ApiError } from '../../api/client';

interface Envelope {
  error?: { code?: string; message?: string; baseUrl?: string };
}

/** Sends a public form; with files as multipart, the text first: the server
 * reads the files only when the anti-spam check has passed. */
export function sendForm(path: string, body: unknown, files: File[] = [], onProgress?: (percent: number) => void): Promise<void> {
  return new Promise((ok, bad) => {
    const x = new XMLHttpRequest();
    x.open('POST', `/api/v1${path}`);
    x.setRequestHeader('Accept', 'application/json');
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100)); };
    x.onerror = () => { bad(new TypeError('network')); };
    x.onload = () => {
      if (x.status >= 200 && x.status < 300) {
        ok();
        return;
      }
      let e: Envelope = {};
      try {
        e = JSON.parse(x.responseText) as Envelope;
      } catch { /* an answer of a proxy */ }
      bad(new ApiError(x.status, e.error?.code ?? 'unknown', e.error?.message ?? x.statusText, e.error?.baseUrl));
    };
    if (files.length === 0) {
      x.setRequestHeader('Content-Type', 'application/json');
      x.send(JSON.stringify(body));
      return;
    }
    const f = new FormData();
    f.append('data', JSON.stringify(body));
    for (const file of files) f.append('file', file, file.name);
    x.send(f);
  });
}
