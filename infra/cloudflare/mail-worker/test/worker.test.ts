import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker, { handle, reasonOf, type Env } from "../src/index";
import { MAX_BODY, type Letter } from "../src/letter";
import { render } from "../src/render";
import { Seen, type SeenState } from "../src/seen";
import { WINDOW_SECONDS } from "../src/signing";
import vectors from "./vectors/mail-v1.json";

const SECRET = vectors.hmac_test_material_b64url;
const NOW = 1767225600;
const SITE = "https://portal.example";
const TOKEN = "abc_-".repeat(9).slice(0, 43);
const letter = { template: "reset", lang: "az", to: "redaktor@example.org", token: TOKEN };

/** Objects that keep what they are told, as Durable Objects do. */
function fakeSeen(status?: number): Env["SEEN"] {
  const all = new Map<string, Seen>();
  return {
    idFromName: (n) => n,
    get: (id) => {
      if (status !== undefined) return { fetch: async () => new Response(null, { status }) };
      const name = id as string;
      if (!all.has(name)) all.set(name, new Seen(memory().state));
      return { fetch: () => (all.get(name) as Seen).fetch() };
    },
  };
}
function memory() {
  const kept = new Map<string, unknown>();
  const alarms: number[] = [];
  const state: SeenState = {
    storage: {
      get: async (k) => kept.get(k),
      put: async (k, v) => void kept.set(k, v),
      setAlarm: async (at) => void alarms.push(at),
      deleteAll: async () => kept.clear(),
    },
  };
  return { state, kept, alarms };
}

function setup(fail?: unknown, seen = fakeSeen()) {
  const send = vi.fn(async (_: unknown) => {
    if (fail !== undefined) throw fail;
    return { messageId: "m" };
  });
  return { env: { MAIL: { send }, SEEN: seen, MAIL_HMAC_SECRET: SECRET, SITE_ORIGIN: SITE } as Env, send };
}
let count = 0;
function request(body: string, o: { time?: number | string; nonce?: string; secret?: string; sig?: string; method?: string; path?: string } = {}): Request {
  const time = String(o.time ?? NOW);
  const nonce = o.nonce ?? Buffer.from(String(count++).padStart(16, "0")).toString("base64url");
  const sig = o.sig ?? createHmac("sha256", Buffer.from(o.secret ?? SECRET, "base64url")).update(`goyce-mail-v1\n${time}\n${nonce}\n${body}`).digest("base64url");
  const method = o.method ?? "POST";
  return new Request(`https://mailer.example${o.path ?? "/v1/send"}`, { method, headers: { "X-Goyce-Time": time, "X-Goyce-Nonce": nonce, "X-Goyce-Signature": sig }, body: method === "POST" ? body : undefined });
}
const codeOf = async (r: Response) => [r.status, ((await r.json()) as { code: string }).code];
const ok = JSON.stringify(letter);

afterEach(() => { vi.restoreAllMocks(); });

describe("a signed letter", () => {
  it("goes out from our address, to the one address, as HTML and as text", async () => {
    const { env, send } = setup();
    expect(await codeOf(await handle(request(ok), env, NOW))).toEqual([202, "sent"]);
    expect(send).toHaveBeenCalledExactlyOnceWith({ to: letter.to, from: { email: "no-reply@goycheashig.az", name: "Göyçə Aşıq Məktəbi" }, ...render(letter as Letter, SITE), headers: { "Content-Language": "az", "Auto-Submitted": "auto-generated" } });
  });
  it.each(vectors.cases)("signed by Go as in the shared vectors: $name", async (c) => {
    const { env, send } = setup();
    expect((await handle(request(c.body, { time: c.time, nonce: c.nonce, sig: c.signature }), env, c.time)).status).toBe(202);
    expect(send).toHaveBeenCalledOnce();
  });
});

describe("refused, and nothing is sent", () => {
  const refused = async (r: Request, now = NOW) => {
    const { env, send } = setup();
    const got = await codeOf(await handle(r, env, now));
    expect(send).not.toHaveBeenCalled();
    return got;
  };
  it("without a signature, with a wrong one, with another secret, for another body", async () => {
    const other = Buffer.alloc(32, 7).toString("base64url");
    const signed = request(ok);
    const changed = new Request(signed.url, { method: "POST", headers: signed.headers, body: ok.replace("redaktor@", "attacker@") });
    for (const r of [request(ok, { sig: "" }), request(ok, { sig: "A".repeat(43) }), request(ok, { secret: other }), changed, request(ok, { nonce: "short" }), request(ok, { time: "soon" })]) {
      expect(await refused(r)).toEqual([403, "forbidden"]);
    }
  });
  it("too old or from the future", async () => {
    expect(await refused(request(ok), NOW + WINDOW_SECONDS + 1)).toEqual([403, "forbidden"]);
    expect(await refused(request(ok), NOW - WINDOW_SECONDS - 1)).toEqual([403, "forbidden"]);
    const { env } = setup();
    expect((await handle(request(ok), env, NOW + WINDOW_SECONDS)).status).toBe(202);
  });
  it("the same request a second time, even at once", async () => {
    const { env, send } = setup();
    const r = () => request(ok, { nonce: "AAECAwQFBgcICQoLDA0ODw" });
    expect((await handle(r(), env, NOW)).status).toBe(202);
    expect(await codeOf(await handle(r(), env, NOW + 10))).toEqual([403, "forbidden"]);
    expect(send).toHaveBeenCalledOnce();
  });
  it("when it is not known whether it is a replay", async () => {
    const { env, send } = setup(undefined, fakeSeen(500));
    expect(await codeOf(await handle(request(ok), env, NOW))).toEqual([503, "unavailable"]);
    expect(send).not.toHaveBeenCalled();
  });
  it("anything but the three letters to one address", async () => {
    const { token, ...plain } = letter;
    const bad: object[] = [
      { ...letter, template: "newsletter" }, { ...letter, template: "TOTP" }, { ...letter, to: "a@example.org, b@example.org" }, { ...letter, to: "Ad <a@example.org>" }, { ...letter, to: ["a@example.org"] }, { ...letter, to: "a@example.org\r\nBcc: b@example.org" },
      { ...letter, lang: "de" }, { ...plain }, { ...letter, token: "" }, { ...letter, token: `${token}a` }, { ...letter, token: `"><a href=//evil.example>x</a>`.padEnd(43).slice(0, 43) }, { ...letter, token: [token] },
      { ...letter, template: "totp" }, { ...letter, template: "password" }, { ...plain, lang: undefined, template: "password" },
      // Nobody brings a text, a link or a second address.
      { ...letter, subject: "x" }, { ...letter, text: "x" }, { ...letter, html: "<b>x</b>" }, { ...letter, link: "https://evil.example/" }, { ...letter, bcc: "b@example.org" }, { template: "reset" }, [],
    ];
    for (const x of bad) expect(await refused(request(JSON.stringify(x))), JSON.stringify(x)).toEqual([422, "bad_letter"]);
    expect(await refused(request("not json"))).toEqual([422, "bad_letter"]);
  });
  it("another address, another method, too much", async () => {
    expect(await refused(request(ok, { path: "/" }))).toEqual([404, "not_found"]);
    expect(await refused(request(ok, { path: "/v1/send?a=1" }))).toEqual([404, "not_found"]);
    expect(await refused(request(ok, { method: "GET" }))).toEqual([405, "method_not_allowed"]);
    expect(await refused(request("x".repeat(MAX_BODY + 1)))).toEqual([413, "too_large"]);
  });
});

describe("what Cloudflare did not take", () => {
  it.each([
    ["E_RECIPIENT_PLAN_RESTRICTED", 422, "recipient_not_verified"],
    ["E_RECIPIENT_NOT_ALLOWED", 422, "recipient_not_verified"],
    ["E_DAILY_LIMIT_EXCEEDED", 429, "limit"],
    ["E_INTERNAL_SERVER_ERROR", 502, "failed"],
  ])("%s", async (code, status, reason) => {
    const { env } = setup(Object.assign(new Error(`about ${letter.to}`), { code }));
    expect(await codeOf(await handle(request(ok), env, NOW))).toEqual([status, reason]);
  });
  it("the older words without a code", () => {
    expect(reasonOf(new Error("destination address is not a verified address"))).toBe("recipient_not_verified");
    expect(reasonOf(null)).toBe("failed");
  });
  it("the log never holds an address, a subject or a text", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    for (const fail of [undefined, Object.assign(new Error(`about ${letter.to}`), { code: "E_DELIVERY_FAILED" })]) await handle(request(ok), setup(fail).env, NOW);
    await handle(request(JSON.stringify({ ...letter, template: "x" })), setup().env, NOW);
    await worker.fetch(request(ok), { ...setup().env, MAIL_HMAC_SECRET: "short" });
    const all = log.mock.calls.flat().join("\n");
    expect(log).toHaveBeenCalledTimes(4);
    for (const s of [letter.to, TOKEN, "reset#"]) expect(all).not.toContain(s);
  });
  it("a secret that is too short sends nothing", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const { env, send } = setup();
    expect((await worker.fetch(request(ok), { ...env, MAIL_HMAC_SECRET: "c2hvcnQ" })).status).toBe(500);
    expect(send).not.toHaveBeenCalled();
  });
});

it("a nonce is forgotten after the window, not before", async () => {
  const { state, kept, alarms } = memory();
  const seen = new Seen(state);
  const from = Date.now();
  expect((await seen.fetch()).status).toBe(204);
  expect((await seen.fetch()).status).toBe(409);
  expect(alarms).toHaveLength(1);
  expect(alarms[0]).toBeGreaterThan(from + 2 * WINDOW_SECONDS * 1000);
  await seen.alarm();
  expect(kept.size).toBe(0);
});
