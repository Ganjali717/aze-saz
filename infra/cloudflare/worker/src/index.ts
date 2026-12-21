// media.goycheashig.az — serves portal_only web versions from R2 (goyce-protected)
// after an HMAC token check. Open media go through cdn.* (R2 custom domain, no
// Worker); masters and restricted are never bound to this Worker.
// Design: docs/infra/PLAN.md §8.7, docs/infra/media-url-signing.md.

import { checkToken, importSecret, parseMediaPath, type Verdict } from "./signing";

// --- Minimal structural types (subset of the Workers runtime API) -------------
export interface R2Range {
  offset?: number;
  length?: number;
  suffix?: number;
}
export interface MediaObject {
  key: string;
  size: number;
  etag: string;
  httpEtag: string;
  uploaded: Date;
  httpMetadata?: { contentType?: string; cacheControl?: string };
  range?: R2Range;
  writeHttpMetadata(headers: Headers): void;
}
export interface MediaObjectBody extends MediaObject {
  body: ReadableStream;
}
export interface MediaBucket {
  head(key: string): Promise<MediaObject | null>;
  get(
    key: string,
    options?: { range?: Headers | R2Range; onlyIf?: Headers },
  ): Promise<MediaObjectBody | MediaObject | null>;
}
export interface CacheLike {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}
export interface Ctx {
  waitUntil(p: Promise<unknown>): void;
}
export interface Env {
  MEDIA: MediaBucket;
  MEDIA_HMAC_SECRET: string;
  /** Comma-separated origins allowed for CORS, e.g. "https://goycheashig.az". */
  ALLOWED_ORIGINS: string;
  /** Upper bound for exp − now, seconds. Default 900 (15 min). */
  MAX_TTL_SECONDS?: string;
  /** Objects up to this size are stored in the edge cache. Default 100 MB. */
  CACHE_MAX_BYTES?: string;
}
export interface Deps {
  now: () => number; // unix seconds
  cache: CacheLike;
}

// --- Helpers ---------------------------------------------------------------------
const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "Cross-Origin-Resource-Policy": "same-site", // no embedding from foreign sites
  "Referrer-Policy": "no-referrer",
  "Content-Disposition": "inline", // portal_only: never offered as a download
};

function plain(status: number, text: string, extra: Record<string, string> = {}): Response {
  return new Response(status === 204 ? null : text, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...SECURITY_HEADERS, ...extra },
  });
}

/** One generic answer for every token problem: no oracle for attackers. */
const FORBIDDEN = () => plain(403, "Forbidden");

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get("Origin");
  const allowed = env.ALLOWED_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);
  const h: Record<string, string> = { Vary: "Origin" };
  if (origin && allowed.includes(origin)) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Access-Control-Expose-Headers"] = "Content-Length, Content-Range, Accept-Ranges, ETag";
  }
  return h;
}

/** Headers sent to the client (the cached copy keeps its own long Cache-Control). */
function clientHeaders(base: Headers, request: Request, env: Env): Headers {
  const h = new Headers(base);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) h.set(k, v);
  for (const [k, v] of Object.entries(corsHeaders(request, env))) h.set(k, v);
  // URLs carry a short-lived token, so browsers may reuse them only briefly.
  h.set("Cache-Control", "private, max-age=300");
  h.set("Accept-Ranges", "bytes");
  return h;
}

function objectHeaders(obj: MediaObject): Headers {
  const h = new Headers();
  obj.writeHttpMetadata(h);
  if (!h.get("Content-Type")) h.set("Content-Type", "application/octet-stream");
  h.set("ETag", obj.httpEtag);
  h.set("Last-Modified", obj.uploaded.toUTCString());
  return h;
}

function hasBody(o: MediaObject | MediaObjectBody): o is MediaObjectBody {
  return "body" in o && (o as MediaObjectBody).body != null;
}

/** Cache key without the token: every valid URL for one object shares one entry. */
function cacheKeyFor(url: URL, key: string): Request {
  return new Request(`${url.protocol}//${url.host}/__obj/${key}`, { method: "GET" });
}

// --- Handler --------------------------------------------------------------------------
let cachedKey: { secret: string; key: CryptoKey } | null = null;
async function hmacKey(env: Env): Promise<CryptoKey> {
  if (!cachedKey || cachedKey.secret !== env.MEDIA_HMAC_SECRET) {
    cachedKey = { secret: env.MEDIA_HMAC_SECRET, key: await importSecret(env.MEDIA_HMAC_SECRET) };
  }
  return cachedKey.key;
}

export async function handle(request: Request, env: Env, ctx: Ctx, deps: Deps): Promise<Response> {
  const url = new URL(request.url);

  if (request.method === "OPTIONS") {
    return plain(204, "", {
      ...corsHeaders(request, env),
      "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
      "Access-Control-Allow-Headers": "Range, If-None-Match, If-Modified-Since",
      "Access-Control-Max-Age": "86400",
    });
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return plain(405, "Method Not Allowed", { Allow: "GET, HEAD, OPTIONS" });
  }
  if (url.search !== "") return FORBIDDEN(); // tokens live in the path only

  const parsed = parseMediaPath(url.pathname);
  const verdict: Verdict = await checkToken(
    await hmacKey(env),
    parsed,
    deps.now(),
    Number(env.MAX_TTL_SECONDS ?? 900),
  );
  if (verdict !== "ok" || !parsed) {
    console.log(JSON.stringify({ event: "media.denied", verdict, path_len: url.pathname.length }));
    return FORBIDDEN();
  }
  const { key } = parsed;

  // HEAD: metadata only.
  if (request.method === "HEAD") {
    const obj = await env.MEDIA.head(key);
    if (!obj) return plain(404, "Not Found");
    const h = clientHeaders(objectHeaders(obj), request, env);
    h.set("Content-Length", String(obj.size));
    return new Response(null, { status: 200, headers: h });
  }

  const cacheKey = cacheKeyFor(url, key);
  const range = request.headers.get("Range");

  // 1. Edge cache. Cache API answers Range requests from a stored full object.
  const cacheProbe = range ? new Request(cacheKey.url, { headers: { Range: range } }) : cacheKey;
  const hit = await deps.cache.match(cacheProbe);
  if (hit) {
    return new Response(hit.body, { status: hit.status, headers: clientHeaders(hit.headers, request, env) });
  }

  // 2. R2.
  const obj = await env.MEDIA.get(key, { range: request.headers, onlyIf: request.headers });
  if (!obj) return plain(404, "Not Found");
  const base = objectHeaders(obj);

  if (!hasBody(obj)) {
    // onlyIf precondition failed: If-None-Match matched (304) or If-Match failed (412).
    const status = request.headers.has("If-None-Match") || request.headers.has("If-Modified-Since") ? 304 : 412;
    return new Response(null, { status, headers: clientHeaders(base, request, env) });
  }

  const maxCache = Number(env.CACHE_MAX_BYTES ?? 100 * 1024 * 1024);
  const partial = range != null && obj.range != null;

  if (partial) {
    const r = obj.range!;
    const offset = r.offset ?? (r.suffix != null ? obj.size - r.suffix : 0);
    const length = r.length ?? (r.suffix != null ? r.suffix : obj.size - offset);
    if (offset < 0 || offset >= obj.size || length <= 0) {
      return plain(416, "Range Not Satisfiable", { "Content-Range": `bytes */${obj.size}` });
    }
    base.set("Content-Range", `bytes ${offset}-${offset + length - 1}/${obj.size}`);
    base.set("Content-Length", String(length));
    // Warm the cache with the whole object in the background, so the next
    // Range request for it is served from the edge.
    if (obj.size <= maxCache) {
      ctx.waitUntil(
        (async () => {
          const full = await env.MEDIA.get(key);
          if (full && hasBody(full)) {
            const h = objectHeaders(full);
            h.set("Cache-Control", "public, max-age=2592000, immutable");
            h.set("Content-Length", String(full.size));
            await deps.cache.put(cacheKey, new Response(full.body, { status: 200, headers: h }));
          }
        })(),
      );
    }
    return new Response(obj.body, { status: 206, headers: clientHeaders(base, request, env) });
  }

  base.set("Content-Length", String(obj.size));
  if (obj.size <= maxCache) {
    const [toClient, toCache] = obj.body.tee();
    const cached = new Headers(base);
    cached.set("Cache-Control", "public, max-age=2592000, immutable"); // keys are content hashes
    ctx.waitUntil(deps.cache.put(cacheKey, new Response(toCache, { status: 200, headers: cached })));
    return new Response(toClient, { status: 200, headers: clientHeaders(base, request, env) });
  }
  return new Response(obj.body, { status: 200, headers: clientHeaders(base, request, env) });
}

export default {
  async fetch(request: Request, env: Env, ctx: Ctx): Promise<Response> {
    try {
      return await handle(request, env, ctx, {
        now: () => Math.floor(Date.now() / 1000),
        cache: (globalThis as unknown as { caches: { default: CacheLike } }).caches.default,
      });
    } catch (err) {
      console.log(JSON.stringify({ event: "media.error", message: String(err) }));
      return plain(500, "Internal Error");
    }
  },
};
