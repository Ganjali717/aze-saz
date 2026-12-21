import { describe, expect, it } from "vitest";
import vectors from "./vectors/media-url-v1.json";
import { checkToken, importSecret, parseMediaPath, sign } from "../src/signing";
import { handle, type CacheLike, type Env, type MediaBucket, type MediaObject, type MediaObjectBody, type R2Range } from "../src/index";

const MATERIAL = vectors.hmac_test_material_b64url;
const NOW = 1767225000; // 10 min before the vectors' exp

// --- Fakes -----------------------------------------------------------------------
function makeObject(key: string, data: Uint8Array, contentType: string, range?: R2Range): MediaObjectBody {
  let bytes = data;
  if (range) {
    const off = range.offset ?? (range.suffix != null ? data.length - range.suffix : 0);
    const len = range.length ?? (range.suffix != null ? range.suffix : data.length - off);
    bytes = data.slice(off, off + len);
  }
  return {
    key,
    size: data.length,
    etag: "abc",
    httpEtag: '"abc"',
    uploaded: new Date("2026-12-01T00:00:00Z"),
    httpMetadata: { contentType },
    range,
    writeHttpMetadata(h: Headers) {
      h.set("Content-Type", contentType);
    },
    body: new Response(bytes as Uint8Array<ArrayBuffer>).body!,
  };
}

function parseRange(h: Headers | R2Range | undefined, size: number): R2Range | undefined {
  if (!h) return undefined;
  if (!(h instanceof Headers)) return h;
  const v = h.get("Range");
  if (!v) return undefined;
  const m = /^bytes=(\d*)-(\d*)$/.exec(v)!;
  if (m[1] === "") return { suffix: Number(m[2]) };
  const offset = Number(m[1]);
  const end = m[2] === "" ? size - 1 : Number(m[2]);
  return { offset, length: end - offset + 1 };
}

function fakeBucket(files: Record<string, { data: Uint8Array; type: string }>) {
  const calls = { get: 0, head: 0 };
  const bucket: MediaBucket = {
    async head(key) {
      calls.head++;
      const f = files[key];
      if (!f) return null;
      const o = makeObject(key, f.data, f.type) as MediaObject;
      return o;
    },
    async get(key, opts) {
      calls.get++;
      const f = files[key];
      if (!f) return null;
      const inm = opts?.onlyIf instanceof Headers ? opts.onlyIf.get("If-None-Match") : null;
      if (inm === '"abc"') {
        const o = makeObject(key, f.data, f.type);
        const { body: _b, ...meta } = o;
        return meta as MediaObject;
      }
      return makeObject(key, f.data, f.type, parseRange(opts?.range, f.data.length));
    },
  };
  return { bucket, calls };
}

function fakeCache(): CacheLike & { store: Map<string, Response> } {
  const store = new Map<string, Response>();
  return {
    store,
    async match(req) {
      const r = store.get(req.url);
      if (!r) return undefined;
      const range = req.headers.get("Range");
      const full = new Uint8Array(await r.clone().arrayBuffer());
      if (!range) return new Response(full, { status: 200, headers: r.headers });
      const rr = parseRange(req.headers, full.length)!;
      const part = full.slice(rr.offset!, rr.offset! + rr.length!);
      const h = new Headers(r.headers);
      h.set("Content-Range", `bytes ${rr.offset}-${rr.offset! + rr.length! - 1}/${full.length}`);
      return new Response(part, { status: 206, headers: h });
    },
    async put(req, res) {
      store.set(req.url, new Response(await res.arrayBuffer(), { status: res.status, headers: res.headers }));
    },
  };
}

function setup(files: Record<string, { data: Uint8Array; type: string }> = {}) {
  const { bucket, calls } = fakeBucket(files);
  const cache = fakeCache();
  const pending: Promise<unknown>[] = [];
  const env: Env = { MEDIA: bucket, MEDIA_HMAC_SECRET: MATERIAL, ALLOWED_ORIGINS: "https://goycheashig.az" };
  const run = async (path: string, init: RequestInit = {}) => {
    const res = await handle(new Request(`https://media.goycheashig.az${path}`, init), env, { waitUntil: (p) => pending.push(p) }, { now: () => NOW, cache });
    await Promise.all(pending.splice(0));
    return res;
  };
  return { run, calls, cache };
}

const AUDIO = new Uint8Array(Array.from({ length: 1000 }, (_, i) => i % 256));
const FILES = {
  "aud/7f3a9c/track.m4a": { data: AUDIO, type: "audio/mp4" },
  "hls/9e8d7c/720p/seg_00042.ts": { data: new Uint8Array([1, 2, 3, 4]), type: "video/mp2t" },
  "aud/1a2b3c/track.m4a": { data: AUDIO, type: "audio/mp4" },
};
const byName = (n: string) => vectors.cases.find((c) => c.name === n)!;

// --- Shared vectors (the contract with the Go API) -------------------------------
describe("shared test vectors", () => {
  it.each(vectors.cases)("$name: sig matches", async (c) => {
    const key = await importSecret(MATERIAL);
    expect(await sign(key, c.scope, c.exp, c.rights)).toBe(c.sig);
    const p = parseMediaPath(c.path)!;
    expect(p.scope).toBe(c.scope);
    expect(p.key).toBe(c.key);
  });
});

// --- Path parsing ----------------------------------------------------------------
describe("parseMediaPath rejects", () => {
  const sig = "A".repeat(43);
  it.each([
    ["traversal", `/v1/0/1767225600/portal_only/${sig}/aud/../secret`],
    ["dot segment", `/v1/0/1767225600/portal_only/${sig}/aud/./x`],
    ["empty segment", `/v1/0/1767225600/portal_only/${sig}/aud//x`],
    ["encoded slash", `/v1/0/1767225600/portal_only/${sig}/aud%2Fx`],
    ["depth covers whole key", `/v1/2/1767225600/portal_only/${sig}/a/b`],
    ["short exp", `/v1/0/176722560/portal_only/${sig}/a/b`],
    ["wrong version", `/v2/0/1767225600/portal_only/${sig}/a/b`],
    ["short sig", `/v1/0/1767225600/portal_only/${"A".repeat(42)}/a/b`],
  ])("%s", (_n, path) => expect(parseMediaPath(path)).toBeNull());
});

describe("checkToken", () => {
  it("rejects expired, too long TTL, wrong signature", async () => {
    const key = await importSecret(MATERIAL);
    const c = byName("file, audio");
    expect(await checkToken(key, parseMediaPath(c.path), c.exp, 900)).toBe("expired");
    expect(await checkToken(key, parseMediaPath(c.path), c.exp - 3600, 900)).toBe("ttl_too_long");
    const tampered = c.path.replace("track.m4a", "track2.m4a");
    expect(await checkToken(key, parseMediaPath(tampered), NOW, 900)).toBe("bad_signature");
    const otherRights = c.path.replace("/portal_only/", "/open/");
    expect(await checkToken(key, parseMediaPath(otherRights), NOW, 900)).toBe("bad_signature");
  });
  it("a valid restricted token is still refused", async () => {
    const key = await importSecret(MATERIAL);
    const c = byName("restricted (valid signature, must still be refused)");
    expect(await checkToken(key, parseMediaPath(c.path), NOW, 900)).toBe("rights_not_served");
  });
  it("short secret is refused at import", async () => {
    await expect(importSecret("c2hvcnQ")).rejects.toThrow();
  });
});

// --- Handler ---------------------------------------------------------------------
describe("handler", () => {
  it("serves a file with security headers and fills the edge cache", async () => {
    const { run, calls, cache } = setup(FILES);
    const c = byName("file, audio");
    const res = await run(c.path, { headers: { Origin: "https://goycheashig.az" } });
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(AUDIO);
    expect(res.headers.get("Content-Type")).toBe("audio/mp4");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Cross-Origin-Resource-Policy")).toBe("same-site");
    expect(res.headers.get("Content-Disposition")).toBe("inline");
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=300");
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://goycheashig.az");
    expect(cache.store.has("https://media.goycheashig.az/__obj/aud/7f3a9c/track.m4a")).toBe(true);
    expect(calls.get).toBe(1);

    // Second request: from the edge cache, no R2 call.
    const res2 = await run(c.path);
    expect(res2.status).toBe(200);
    expect(calls.get).toBe(1);
    expect(res2.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("answers Range with 206 and Content-Range, then from cache", async () => {
    const { run, calls } = setup(FILES);
    const c = byName("file, audio");
    const res = await run(c.path, { headers: { Range: "bytes=100-199" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("Content-Range")).toBe("bytes 100-199/1000");
    expect(res.headers.get("Content-Length")).toBe("100");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(AUDIO.slice(100, 200));
    const before = calls.get; // range read + background full read for cache warm-up
    const res2 = await run(c.path, { headers: { Range: "bytes=0-9" } });
    expect(res2.status).toBe(206);
    expect(calls.get).toBe(before);
  });

  it("HLS: a prefix token opens other files under the prefix", async () => {
    const { run } = setup(FILES);
    const seg = byName("hls segment under same prefix");
    expect((await run(seg.path)).status).toBe(200);
    // Same signature, path escaped from the prefix → refused.
    const escaped = seg.path.replace("hls/9e8d7c/720p", "hls/other/720p");
    expect((await run(escaped)).status).toBe(403);
  });

  it("refuses restricted even with a valid signature", async () => {
    const { run, calls } = setup(FILES);
    const res = await run(byName("restricted (valid signature, must still be refused)").path);
    expect(res.status).toBe(403);
    expect(calls.get + calls.head).toBe(0); // never touches R2
  });

  it("refuses tokens in the query string, bad methods, missing objects", async () => {
    const { run } = setup(FILES);
    const c = byName("file, audio");
    expect((await run(c.path + "?x=1")).status).toBe(403);
    expect((await run(c.path, { method: "POST" })).status).toBe(405);
    const img = byName("file, image"); // valid token, object not in bucket
    expect((await run(img.path)).status).toBe(404);
  });

  it("uses one generic 403 body for all token failures", async () => {
    const { run } = setup(FILES);
    const c = byName("file, audio");
    const a = await run(c.path.replace("/portal_only/", "/open/"));
    const b = await run("/v1/0/1767225600/portal_only/" + "A".repeat(43) + "/aud/7f3a9c/track.m4a");
    expect(a.status).toBe(403);
    expect(b.status).toBe(403);
    expect(await a.text()).toBe(await b.text());
  });

  it("HEAD returns size without body; If-None-Match gives 304", async () => {
    const { run } = setup(FILES);
    const c = byName("file, audio");
    const head = await run(c.path, { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(head.headers.get("Content-Length")).toBe("1000");
    const nm = await run(c.path, { headers: { "If-None-Match": '"abc"' } });
    expect(nm.status).toBe(304);
  });

  it("CORS preflight only reflects allowed origins", async () => {
    const { run } = setup(FILES);
    const ok = await run("/anything", { method: "OPTIONS", headers: { Origin: "https://goycheashig.az" } });
    expect(ok.status).toBe(204);
    expect(ok.headers.get("Access-Control-Allow-Origin")).toBe("https://goycheashig.az");
    const evil = await run("/anything", { method: "OPTIONS", headers: { Origin: "https://evil.example" } });
    expect(evil.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});

// --- Prefix escape and path tricks (shared attack vectors) -----------------------
describe("attack vectors: every one is refused", () => {
  it.each(vectors.attacks)("$name", async (a) => {
    const { run, calls } = setup(FILES);
    // 1. Through the full handler, as the runtime would deliver it.
    const res = await run(a.path_raw);
    expect(res.status).toBe(403);
    expect(calls.get + calls.head).toBe(0);
    // 2. The normalized path on its own never yields an "ok" verdict.
    const key = await importSecret(MATERIAL);
    expect(await checkToken(key, parseMediaPath(a.path_seen), NOW, 900)).not.toBe("ok");
  });

  it("raw path tricks are refused before parsing", () => {
    for (const p of ["/v1/a/%2e%2e/b", "/v1/a/%252e/b", "/v1/a\\b", "/v1//a", "/v1/a/./b", "/v1/a/../b", "/v1/a/.."]) {
      expect(parseMediaPath(p)).toBeNull();
    }
  });
});

// --- Token must never reach logs ----------------------------------------------------
describe("logging", () => {
  it("denials and successes never log the signature or the path", async () => {
    const lines: string[] = [];
    const orig = console.log;
    console.log = (...args: unknown[]) => void lines.push(args.map(String).join(" "));
    try {
      const { run } = setup(FILES);
      const c = byName("file, audio");
      await run(c.path);
      await run(c.path.replace("/portal_only/", "/open/"));
      for (const a of vectors.attacks) await run(a.path_raw);
    } finally {
      console.log = orig;
    }
    const all = lines.join("\n");
    for (const c of vectors.cases) expect(all).not.toContain(c.sig);
    expect(all).not.toContain("/v1/");
  });
});
