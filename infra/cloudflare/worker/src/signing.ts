// Media URL signing, format v1. The Go API signs, this Worker verifies.
// Spec and shared test vectors: docs/infra/media-url-signing.md,
// infra/cloudflare/worker/test/vectors/media-url-v1.json.
//
// URL path:  /v1/<depth>/<exp>/<rights>/<sig>/<key...>
//   depth  0      → the signature covers exactly <key>
//          1..16  → it covers every key under the first <depth> segments
//                   (HLS: playlists reference segments by relative path, so the
//                   token must live in the path, not in the query string)
//   exp    unix seconds, 10 digits
//   rights only "portal_only" is ever served by this Worker
//   sig    base64url (no padding) of HMAC-SHA256(secret, canonical)
// canonical = "goyce-media-v1\n" + scope + "\n" + exp + "\n" + rights
//   scope = key                                     (depth 0)
//         = first <depth> segments joined by "/" + "/"  (depth > 0)

export const CANONICAL_PREFIX = "goyce-media-v1";
export const SERVED_RIGHTS = "portal_only";
const MAX_DEPTH = 16;
const MAX_KEY_LENGTH = 512;
const SEGMENT_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const PATH_RE = /^\/v1\/(\d{1,2})\/(\d{10})\/([a-z_]{1,32})\/([A-Za-z0-9_-]{43})\/(.+)$/;

export interface ParsedMediaPath {
  depth: number;
  exp: number;
  rights: string;
  sig: string;
  key: string;
  scope: string;
}

/**
 * Explicit rejection of path tricks, checked before anything else (decision EM:
 * normalize before the signature check). The runtime's WHATWG URL parser already
 * collapses "..", "%2e" and "\\"; whatever survives that is refused here:
 * any percent-encoding (covers %2e, %2f, %5c and double encoding %25xx),
 * backslashes, empty segments, "." and ".." segments.
 * Keys never need any of these (content-hash keys, [A-Za-z0-9._-] segments).
 */
export function hasPathTricks(pathname: string): boolean {
  return (
    pathname.includes("%") ||
    pathname.includes("\\") ||
    pathname.includes("//") ||
    /(^|\/)\.{1,2}(\/|$)/.test(pathname)
  );
}

/** Parses and syntactically validates a request path. Returns null on any defect. */
export function parseMediaPath(pathname: string): ParsedMediaPath | null {
  if (hasPathTricks(pathname)) return null;
  const m = PATH_RE.exec(pathname);
  if (!m) return null;
  const depth = Number(m[1]);
  const key = m[5];
  if (key.length > MAX_KEY_LENGTH) return null;
  const segments = key.split("/");
  // Every segment must start with an alphanumeric: rules out "", ".", "..", "%2e".
  if (!segments.every((s) => SEGMENT_RE.test(s))) return null;
  if (depth > MAX_DEPTH || depth >= segments.length) return null;
  // The scope is derived from the (already normalized, validated) key itself,
  // so a key outside the signed prefix yields a different scope and fails HMAC.
  const scope = depth === 0 ? key : segments.slice(0, depth).join("/") + "/";
  return { depth, exp: Number(m[2]), rights: m[3], sig: m[4], key, scope };
}

export function canonicalString(scope: string, exp: number, rights: string): string {
  return `${CANONICAL_PREFIX}\n${scope}\n${exp}\n${rights}`;
}

export function base64urlEncode(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function base64urlDecode(s: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error("invalid base64url");
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** The secret is 32+ random bytes, stored base64url-encoded. */
export async function importSecret(secretB64url: string): Promise<CryptoKey> {
  const raw = base64urlDecode(secretB64url);
  if (raw.length < 32) throw new Error("MEDIA_HMAC_SECRET must decode to at least 32 bytes");
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

export async function sign(key: CryptoKey, scope: string, exp: number, rights: string): Promise<string> {
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(canonicalString(scope, exp, rights)));
  return base64urlEncode(new Uint8Array(mac));
}

/** Constant-time check (crypto.subtle.verify compares in constant time). */
export async function verifySignature(key: CryptoKey, p: ParsedMediaPath): Promise<boolean> {
  let sig: Uint8Array<ArrayBuffer>;
  try {
    sig = base64urlDecode(p.sig);
  } catch {
    return false;
  }
  if (sig.length !== 32) return false;
  return crypto.subtle.verify("HMAC", key, sig, new TextEncoder().encode(canonicalString(p.scope, p.exp, p.rights)));
}

export type Verdict = "ok" | "malformed" | "expired" | "ttl_too_long" | "bad_signature" | "rights_not_served";

/** Full token check in the order cheap → expensive. */
export async function checkToken(
  key: CryptoKey,
  p: ParsedMediaPath | null,
  nowSec: number,
  maxTtlSec: number,
  skewSec = 60,
): Promise<Verdict> {
  if (!p) return "malformed";
  if (p.exp <= nowSec) return "expired";
  if (p.exp > nowSec + maxTtlSec + skewSec) return "ttl_too_long";
  if (!(await verifySignature(key, p))) return "bad_signature";
  // Checked after the signature on purpose: a valid token for any other rights
  // value (e.g. "restricted") is still never served from this Worker.
  if (p.rights !== SERVED_RIGHTS) return "rights_not_served";
  return "ok";
}
