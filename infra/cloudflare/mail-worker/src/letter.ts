// What may be sent: three letters, to one address, in the words of
// letters.json. The api says which letter and to whom; it sends no text and no
// links, so even with the secret this is no open relay.
import words from "./letters.json";

export const TEMPLATES = ["reset", "password", "totp"] as const;
export const LANGS = ["az", "en", "ru"] as const;
export type Lang = (typeof LANGS)[number];
export type Letter = { lang: Lang; to: string } & ({ template: "reset"; token: string } | { template: "password" | "totp" });
export interface Words {
  subject: string;
  title: string;
  body: string[];
  button?: string;
  terms?: string;
  not_you: string;
}
export const WORDS: Record<(typeof TEMPLATES)[number], Record<Lang, Words>> = words;

export const MAX_BODY = 4 * 1024;
const ADDRESS_RE = /^[^\s@<>,;:"()[\]\\]{1,64}@[A-Za-z0-9.-]{1,190}$/;
/** 32 random bytes in base64url (backend/internal/auth). */
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => (list as readonly unknown[]).includes(v);

/** The letter, or null when it is not one of ours. */
export function parseLetter(body: Uint8Array): Letter | null {
  let v: unknown;
  try {
    v = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
  } catch {
    return null;
  }
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const { template, lang, to, token, ...more } = v as Record<string, unknown>;
  if (Object.keys(more).length > 0) return null;
  if (!oneOf(TEMPLATES, template) || !oneOf(LANGS, lang)) return null;
  if (typeof to !== "string" || !ADDRESS_RE.test(to)) return null;
  if (template !== "reset") return token === undefined ? { template, lang, to } : null;
  return typeof token === "string" && TOKEN_RE.test(token) ? { template, lang, to, token } : null;
}
