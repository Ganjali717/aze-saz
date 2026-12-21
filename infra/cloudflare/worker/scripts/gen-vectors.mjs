// Generates the shared test vectors for media URL signing v1.
// The HMAC material below is a public TEST value only — never used anywhere else.
// Go (backend) and the Worker must both reproduce every "sig" exactly.
import { webcrypto as crypto } from "node:crypto";

const TEST_MATERIAL_B64URL = "dGVzdC1vbmx5LXNlY3JldC0wMTIzNDU2Nzg5YWJjZGVm"; // "test-only-secret-0123456789abcdef"
const b64url = (b) => Buffer.from(b).toString("base64url");
const raw = Buffer.from(TEST_MATERIAL_B64URL, "base64url");
const key = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);

const cases = [
  { name: "file, audio", key: "aud/7f3a9c/track.m4a", depth: 0, exp: 1767225600, rights: "portal_only" },
  { name: "file, image", key: "img/0b1c2d/1280.avif", depth: 0, exp: 1767225900, rights: "portal_only" },
  { name: "hls prefix depth 2", key: "hls/9e8d7c/master.m3u8", depth: 2, exp: 1767225600, rights: "portal_only" },
  { name: "hls segment under same prefix", key: "hls/9e8d7c/720p/seg_00042.ts", depth: 2, exp: 1767225600, rights: "portal_only" },
  { name: "restricted (valid signature, must still be refused)", key: "aud/1a2b3c/track.m4a", depth: 0, exp: 1767225600, rights: "restricted" },
];

const out = { version: "goyce-media-v1", hmac_test_material_b64url: TEST_MATERIAL_B64URL, cases: [] };
for (const c of cases) {
  const segs = c.key.split("/");
  const scope = c.depth === 0 ? c.key : segs.slice(0, c.depth).join("/") + "/";
  const canonical = `goyce-media-v1\n${scope}\n${c.exp}\n${c.rights}`;
  const sig = b64url(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(canonical)));
  out.cases.push({ ...c, scope, canonical, sig, path: `/v1/${c.depth}/${c.exp}/${c.rights}/${sig}/${c.key}` });
}
// Attacks: every one must be REJECTED. The signature is the valid one for the
// HLS prefix case (scope "hls/9e8d7c/"). "path_raw" is what an attacker sends;
// "path_seen" is the path after WHATWG URL parsing, which is what the Worker
// (and Go's net/url-based checks) actually see. Both must be refused.
const hls = out.cases.find((c) => c.name === "hls prefix depth 2");
const pre = `/v1/2/${hls.exp}/portal_only/${hls.sig}/`;
const attacks = [
  ["escape prefix with ../ (normalized → other prefix, HMAC fails)", pre + "hls/9e8d7c/../other/seg_00001.ts"],
  ["escape prefix with encoded %2e%2e", pre + "hls/9e8d7c/%2e%2e/other/seg_00001.ts"],
  ["escape prefix with double-encoded %252e%252e", pre + "hls/9e8d7c/%252e%252e/other/seg_00001.ts"],
  ["sibling prefix: string-prefix confusion hls/9e8d7cX/", pre + "hls/9e8d7cX/seg_00001.ts"],
  ["widen scope: depth 2 → 1 with the same signature", `/v1/1/${hls.exp}/portal_only/${hls.sig}/hls/9e8d7c/master.m3u8`],
  ["encoded slash %2F inside a segment", pre + "hls%2F9e8d7c/master.m3u8"],
  ["backslash separator", pre + "hls/9e8d7c\\..\\other/seg_00001.ts"],
  ["empty segment //", pre + "hls//9e8d7c/master.m3u8"],
  ["depth equal to segment count (scope = whole key as prefix)", `/v1/3/${hls.exp}/portal_only/${hls.sig}/hls/9e8d7c/master.m3u8`],
];
out.attacks = attacks.map(([name, path_raw]) => ({
  name,
  path_raw,
  path_seen: new URL(path_raw, "https://media.goycheashig.az").pathname,
  expect: "reject",
}));
process.stdout.write(JSON.stringify(out, null, 2) + "\n");
