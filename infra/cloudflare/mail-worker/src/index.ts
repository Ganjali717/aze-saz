// mailer.goycheashig.az — sends the letters of the editors' panel. Takes only
// signed POST requests of our api (signing.ts), each once (seen.ts), and only
// three letters (letter.ts), which it makes itself (render.ts). To whom is
// decided by the api: the address of an existing editor.

import { MAX_BODY, parseLetter } from "./letter";
import { BRAND, render } from "./render";
import { check, importSecret } from "./signing";

export { Seen } from "./seen";

export interface Env {
  MAIL: { send(m: { to: string; from: { email: string; name: string }; subject: string; html: string; text: string; headers?: Record<string, string> }): Promise<{ messageId: string }> };
  SEEN: { idFromName(name: string): unknown; get(id: unknown): { fetch(url: string): Promise<Response> } };
  MAIL_HMAC_SECRET: string;
  SITE_ORIGIN: string;
}

const FROM = { email: "no-reply@goycheashig.az", name: BRAND };

const answer = (status: number, code: string) =>
  new Response(JSON.stringify({ code }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
/** One answer to whatever is wrong with the signature: no hint which part. */
const forbidden = () => answer(403, "forbidden");

let cached: { secret: string; key: CryptoKey } | null = null;
async function keyOf(secret: string): Promise<CryptoKey> {
  if (cached?.secret !== secret) cached = { secret, key: await importSecret(secret) };
  return cached.key;
}

/** Why Cloudflare did not take the letter, in the words the api knows. */
export function reasonOf(err: unknown): "recipient_not_verified" | "limit" | "failed" {
  const { code, message } = (typeof err === "object" && err !== null ? err : {}) as { code?: unknown; message?: unknown };
  if (code === "E_RECIPIENT_PLAN_RESTRICTED" || code === "E_RECIPIENT_NOT_ALLOWED") return "recipient_not_verified";
  if (code === "E_RATE_LIMIT_EXCEEDED" || code === "E_DAILY_LIMIT_EXCEEDED") return "limit";
  // Email Routing says it without a code.
  if (typeof message === "string" && /destination address is not a verified address/i.test(message)) return "recipient_not_verified";
  return "failed";
}

export async function handle(request: Request, env: Env, now: number): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname !== "/v1/send" || url.search !== "") return answer(404, "not_found");
  if (request.method !== "POST") return answer(405, "method_not_allowed");
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY) return answer(413, "too_large");
  const body = new Uint8Array(await request.arrayBuffer());
  if (body.length > MAX_BODY) return answer(413, "too_large");

  const { verdict, nonce } = await check(await keyOf(env.MAIL_HMAC_SECRET), request.headers, body, now);
  if (verdict !== "ok") {
    console.log(JSON.stringify({ event: "mail.denied", verdict }));
    return forbidden();
  }
  const seen = await env.SEEN.get(env.SEEN.idFromName(nonce)).fetch("https://seen/");
  if (seen.status === 409) {
    console.log(JSON.stringify({ event: "mail.denied", verdict: "replay" }));
    return forbidden();
  }
  if (seen.status !== 204) return answer(503, "unavailable"); // not sure: not sent

  const letter = parseLetter(body);
  if (!letter) {
    console.log(JSON.stringify({ event: "mail.refused" }));
    return answer(422, "bad_letter");
  }
  try {
    // text and html: Cloudflare makes them multipart/alternative.
    await env.MAIL.send({ to: letter.to, from: FROM, ...render(letter, env.SITE_ORIGIN), headers: { "Content-Language": letter.lang, "Auto-Submitted": "auto-generated" } });
  } catch (err) {
    const reason = reasonOf(err);
    const code = (err as { code?: unknown } | null)?.code;
    // The message of the error may hold the address: only its code is kept.
    console.log(JSON.stringify({ event: "mail.not_sent", template: letter.template, reason, code: typeof code === "string" ? code : "" }));
    return answer(reason === "recipient_not_verified" ? 422 : reason === "limit" ? 429 : 502, reason);
  }
  console.log(JSON.stringify({ event: "mail.sent", template: letter.template }));
  return answer(202, "sent");
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await handle(request, env, Math.floor(Date.now() / 1000));
    } catch (err) {
      console.log(JSON.stringify({ event: "mail.error", name: err instanceof Error ? err.name : "" }));
      return answer(500, "error");
    }
  },
};
