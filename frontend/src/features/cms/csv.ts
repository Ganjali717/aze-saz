import { ApiError } from '../../api/client';
import { csrfToken } from './api';

export interface ImportRow {
  line: number;
  kind: string;
  id: string;
  title: string;
  status: 'create' | 'update' | 'same' | 'error';
  changes: string[];
  code?: string;
  message?: string;
}

/** Sends the file: without a range the server only reports, with one it
 * saves the rows [from, to). */
export async function sendCsv(file: File, from?: number, to?: number): Promise<{ rows: ImportRow[]; total: number }> {
  const range = from === undefined ? '' : `?apply=1&from=${String(from)}&to=${String(to)}`;
  const res = await fetch(`/api/v1/cms/import${range}`, {
    method: 'POST',
    body: file,
    credentials: 'same-origin',
    headers: { 'X-CSRF-Token': csrfToken(), 'Content-Type': 'text/csv', Accept: 'application/json' },
  });
  if (!res.ok) {
    const e = ((await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } }).error;
    throw new ApiError(res.status, e?.code ?? 'unknown', e?.message ?? res.statusText);
  }
  return (await res.json()) as { rows: ImportRow[]; total: number };
}
