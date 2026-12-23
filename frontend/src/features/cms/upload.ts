import { ApiError } from '../../api/client';
import { csrfToken } from './api';

/** What a media item accepts (backend media.Detect decides by content). */
export const MEDIA_ACCEPT = 'audio/*,video/mp4,video/webm,image/jpeg,image/png,image/webp,application/pdf,.mp3,.m4a,.wav,.flac,.ogg,.opus,.mp4,.webm,.jpg,.jpeg,.png,.webp,.pdf';
export const MEDIA_MAX = 2 * 2 ** 30; // backend maxCMSUpload

/** Uploads the file of a media item. XMLHttpRequest, because fetch does not
 * report how much was sent. Aborting rejects with an AbortError. */
export function uploadMedia(id: string, file: File, onProgress: (percent: number) => void, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    const body = new FormData();
    body.append('file', file);
    x.open('POST', `/api/v1/cms/media/${encodeURIComponent(id)}/file`);
    x.setRequestHeader('X-CSRF-Token', csrfToken());
    x.setRequestHeader('Accept', 'application/json');
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress((e.loaded / e.total) * 100); };
    x.onerror = () => { reject(new TypeError('network')); };
    x.onabort = () => { reject(new DOMException('aborted', 'AbortError')); };
    x.onload = () => {
      if (x.status < 400) {
        resolve();
        return;
      }
      let e: { code?: string; message?: string } = {};
      try {
        e = (JSON.parse(x.responseText) as { error?: typeof e }).error ?? {};
      } catch {
        // A proxy's own page: the status says enough.
      }
      reject(new ApiError(x.status, e.code ?? 'unknown', e.message ?? x.statusText));
    };
    signal?.addEventListener('abort', () => { x.abort(); });
    x.send(body);
  });
}
