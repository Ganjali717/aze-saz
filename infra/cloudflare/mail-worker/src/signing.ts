// The signature of a request, format v1. The Go API signs
// (backend/internal/mail/worker.go), this Worker verifies; both are tested
// against test/vectors/mail-v1.json.
//
// Headers: X-Goyce-Time (unix seconds), X-Goyce-Nonce (22 base64url
// characters, 16 random bytes), X-Goyce-Signature = base64url(HMAC-SHA256(
//   secret, "goyce-mail-v1\n" + time + "\n" + nonce + "\n" + body)).

export const PREFIX = "goyce-mail-v1";
/** How far the clock of a request may be from ours. */
export const WINDOW_SECONDS = 300;

const TIME_RE = /^\d{10}$/;
const NONCE_RE = /^[A-Za-z0-9_-]{22}$/;
const SIG_RE = /^[A-Za-z0-9_-]{43}$/;

function decode(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** The secret is 32 or more random bytes, stored base64url-encoded. */
export async function importSecret(secret: string): Promise<CryptoKey> {
  if (!/^[A-Za-z0-9_-]+$/.test(secret)) throw new Error("MAIL_HMAC_SECRET is not base64url");
  const raw = decode(secret);
  if (raw.length < 32) throw new Error("MAIL_HMAC_SECRET must decode to at least 32 bytes");
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
}

export type Verdict = "ok" | "malformed" | "expired" | "bad_signature";

export async function check(key: CryptoKey, headers: Headers, body: Uint8Array, now: number): Promise<{ verdict: Verdict; nonce: string }> {
  const time = headers.get("X-Goyce-Time") ?? "";
  const nonce = headers.get("X-Goyce-Nonce") ?? "";
  const sig = headers.get("X-Goyce-Signature") ?? "";
  if (!TIME_RE.test(time) || !NONCE_RE.test(nonce) || !SIG_RE.test(sig)) return { verdict: "malformed", nonce: "" };
  if (Math.abs(now - Number(time)) > WINDOW_SECONDS) return { verdict: "expired", nonce };
  const head = new TextEncoder().encode(`${PREFIX}\n${time}\n${nonce}\n`);
  const signed = new Uint8Array(new ArrayBuffer(head.length + body.length));
  signed.set(head);
  signed.set(body, head.length);
  // subtle.verify compares in constant time.
  const ok = await crypto.subtle.verify("HMAC", key, decode(sig), signed);
  return { verdict: ok ? "ok" : "bad_signature", nonce };
}
