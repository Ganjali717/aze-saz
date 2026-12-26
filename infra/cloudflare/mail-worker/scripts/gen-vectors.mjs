// Shared test vectors of the mail signature v1 for Go and the Worker.
// The HMAC material is a public TEST value only — never used anywhere else.
import { createHmac } from "node:crypto";

const material = "dGVzdC1vbmx5LXNlY3JldC0wMTIzNDU2Nzg5YWJjZGVm"; // "test-only-secret-0123456789abcdef"
const cases = [
  { name: "reset", time: 1767225600, nonce: "AAECAwQFBgcICQoLDA0ODw", body: JSON.stringify({ template: "reset", to: "redaktor@example.org", subject: "Göyçə: yeni parol", text: "Salam!\nhttps://portal.example/cms/reset#abc" }) },
  { name: "password", time: 1767225601, nonce: "_-_-_-_-_-_-_-_-_-_-_w", body: JSON.stringify({ template: "password", to: "redaktor@example.org", subject: "şifrəniz dəyişdirildi", text: "Salam!" }) },
  { name: "totp", time: 1767225602, nonce: "EBESExQVFhcYGRobHB0eHw", body: JSON.stringify({ template: "totp", to: "redaktor@example.org", subject: "iki mərhələli giriş sıfırlandı", text: "Salam!\nhttps://portal.example/cms/login səhifəsində daxil olun." }) },
];
const out = { version: "goyce-mail-v1", hmac_test_material_b64url: material, cases: cases.map((c) => ({ ...c, signature: createHmac("sha256", Buffer.from(material, "base64url")).update(`goyce-mail-v1\n${c.time}\n${c.nonce}\n${c.body}`).digest("base64url") })) };
console.log(JSON.stringify(out, null, 2));
