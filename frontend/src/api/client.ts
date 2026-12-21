// Thin fetch wrapper for the portal API (ARCHITECTURE §6).

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ErrorEnvelope {
  error?: { code?: string; message?: string };
}

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`/api/v1${path}`, { headers: { Accept: 'application/json' }, signal });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as ErrorEnvelope;
    throw new ApiError(res.status, body.error?.code ?? 'unknown', body.error?.message ?? res.statusText);
  }
  return (await res.json()) as T;
}
