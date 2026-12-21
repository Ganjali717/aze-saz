import { vi } from 'vitest';

// A JSON body (200), or { status, body? } for an error response.
export type MockReply = unknown;

function isStatus(r: unknown): r is { status: number; body?: unknown } {
  return typeof r === 'object' && r !== null && 'status' in r && typeof r.status === 'number';
}

// Stubs global fetch for /api/v1 calls. Keys are API paths without the
// prefix; a key with "?" must match the query exactly, a key without "?"
// matches any query. Unknown paths answer 404. Returns the call log.
export function mockApi(routes: Record<string, MockReply>) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string | URL) => {
      const url = new URL(input, 'http://test');
      const path = url.pathname.replace(/^\/api\/v1/, '');
      const full = path + url.search;
      calls.push(full);
      const reply = full in routes ? routes[full] : routes[path];
      if (reply === undefined) {
        return Promise.resolve(new Response(JSON.stringify({ error: { code: 'not_found', message: 'not found' } }), { status: 404 }));
      }
      if (isStatus(reply)) {
        return Promise.resolve(new Response(JSON.stringify(reply.body ?? { error: { code: 'x', message: 'x' } }), { status: reply.status }));
      }
      return Promise.resolve(new Response(JSON.stringify(reply), { status: 200 }));
    }),
  );
  return calls;
}
