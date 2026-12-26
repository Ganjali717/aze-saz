// Shared test vectors of the mail signature v1 for Go and the Worker.
// The HMAC material is a public TEST value only — never used anywhere else.
import { createHmac } from "node:crypto";

const material = "dGVzdC1vbmx5LXNlY3JldC0wMTIzNDU2Nzg5YWJjZGVm"; // "test-only-secret-0123456789abcdef"
const to = "redaktor@example.org";
const cases = [
  { name: "reset", time: 1767225600, nonce: "AAECAwQFBgcICQoLDA0ODw", body: JSON.stringify({ lang: "az", template: "reset", to, token: "A".repeat(43) }) },
  { name: "password", time: 1767225601, nonce: "_-_-_-_-_-_-_-_-_-_-_w", body: JSON.stringify({ lang: "ru", template: "password", to }) },
  { name: "totp", time: 1767225602, nonce: "EBESExQVFhcYGRobHB0eHw", body: JSON.stringify({ lang: "en", template: "totp", to }) },
];
const out = { version: "goyce-mail-v1", hmac_test_material_b64url: material, cases: cases.map((c) => ({ ...c, signature: createHmac("sha256", Buffer.from(material, "base64url")).update(`goyce-mail-v1\n${c.time}\n${c.nonce}\n${c.body}`).digest("base64url") })) };
console.log(JSON.stringify(out, null, 2));
