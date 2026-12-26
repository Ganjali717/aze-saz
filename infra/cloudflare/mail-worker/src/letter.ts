// What may be sent: three letters, to one address, in plain text, with links to
// our own panel only. Even with the secret this is no open relay.

export const TEMPLATES = ["reset", "password", "totp"] as const;
export interface Letter {
  template: (typeof TEMPLATES)[number];
  to: string;
  subject: string;
  text: string;
}

export const MAX_BODY = 16 * 1024;
const FIELDS = ["subject", "template", "text", "to"];
const ADDRESS_RE = /^[^\s@<>,;:"()[\]\\]{1,64}@[A-Za-z0-9.-]{1,190}$/;

/** The letter, or null when it is not one of ours. */
export function parseLetter(body: Uint8Array, site: string): Letter | null {
  let v: unknown;
  try {
    v = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
  } catch {
    return null;
  }
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (Object.keys(o).sort().join() !== FIELDS.join()) return null;
  const { template, to, subject, text } = o;
  if (typeof template !== "string" || typeof to !== "string" || typeof subject !== "string" || typeof text !== "string") return null;
  if (!(TEMPLATES as readonly string[]).includes(template)) return null;
  if (!ADDRESS_RE.test(to)) return null;
  if (subject === "" || subject.length > 200 || /[\r\n\0]/.test(subject)) return null;
  if (text === "" || text.includes("\0")) return null;
  for (const m of text.matchAll(/[a-z][a-z0-9+.-]*:\/\/[^\s]*/gi)) {
    if (m[0] !== site && !m[0].startsWith(`${site}/`)) return null;
  }
  return { template: template as Letter["template"], to, subject, text };
}
