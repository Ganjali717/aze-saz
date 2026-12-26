// A letter as mail programs can show it: tables and inline styles, system
// fonts, no scripts, nothing loaded but the mark of our own site. Everything
// put into the HTML is escaped, and every link leads to our site.
import { WORDS, type Lang, type Letter } from "./letter";

export const BRAND = "Göyçə Aşıq Məktəbi";
const MOTTO = "SÖZ · SAZ · YADDAŞ";
/** frontend/public/brand/mail-logo.png: logo-mark.svg at twice the size. */
const LOGO = "/brand/mail-logo.png";

// The colours of frontend/src/styles/tokens.css: mail programs know no var().
const C = { ink: "#1b1916", muted: "#5a544b", parch: "#f1eee8", paper: "#faf9f6", line: "#ddd8cd", pom: "#8f2d2a", gold: "#b88a3e", gold2: "#d9b36a", teal: "#24403b", on: "#ffffff" };
const SANS = "font-family:Arial,Helvetica,sans-serif;";
const SERIF = "font-family:Georgia,'Times New Roman',serif;";

const LOGO_ALT: Record<Lang, string> = { az: "Loqo", en: "Logo", ru: "Логотип" };
const BY_HAND: Record<Lang, string> = {
  az: "Düymə işləmirsə, bu keçidi brauzerdə açın:",
  en: "If the button does not work, open this link in the browser:",
  ru: "Если кнопка не работает, откройте эту ссылку в браузере:",
};

export interface Rendered { subject: string; html: string; text: string }

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export function render(l: Letter, site: string): Rendered {
  const w = WORDS[l.template][l.lang];
  const link = l.template === "reset" ? `${site}/cms/reset#${l.token}` : l.template === "totp" ? `${site}/cms/login` : null;
  const host = new URL(site).host;
  const subject = `${BRAND}: ${w.subject}`;

  const text = [...w.body, link, w.terms, w.not_you, `${BRAND}\n${site}`].filter((p) => p).join("\n\n") + "\n";

  const p = (s: string, style = "") => `<p style="margin:0 0 16px;${SANS}font-size:16px;line-height:25px;color:${C.ink};${style}">${s}</p>`;
  const action = link === null ? "" : `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr>
<td align="center" bgcolor="${C.pom}" style="background-color:${C.pom};border-radius:8px;mso-padding-alt:16px 32px;"><a href="${esc(link)}" style="display:inline-block;padding:16px 32px;${SANS}font-size:17px;line-height:22px;font-weight:bold;color:${C.on};text-decoration:none;border-radius:8px;">${esc(w.button ?? "")}</a></td>
</tr></table>
${p(esc(BY_HAND[l.lang]), `font-size:14px;line-height:21px;margin-bottom:4px;color:${C.muted};`)}
${p(`<a href="${esc(link)}" style="color:${C.pom};text-decoration:underline;word-break:break-all;">${esc(link)}</a>`, "font-size:14px;line-height:21px;margin-bottom:24px;")}`;
  const terms = w.terms ? p(esc(w.terms)) : "";

  const html = `<!DOCTYPE html>
<html lang="${l.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${esc(subject)}</title>
<style>:root{color-scheme:light only;}@media (max-width:480px){.pad{padding-left:20px !important;padding-right:20px !important;}}</style>
</head>
<body style="margin:0;padding:0;background-color:${C.parch};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;">${esc(w.body[0] ?? "")}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.parch}" style="background-color:${C.parch};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
<tr><td class="pad" bgcolor="${C.teal}" style="background-color:${C.teal};padding:22px 32px;border-radius:12px 12px 0 0;border-bottom:3px solid ${C.gold};">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="56" valign="middle" style="padding-right:16px;"><img src="${esc(site + LOGO)}" width="56" height="56" alt="${esc(LOGO_ALT[l.lang])}" style="display:block;border:0;${SANS}font-size:13px;color:${C.gold2};"></td>
<td valign="middle"><div lang="az" style="${SERIF}font-size:22px;line-height:28px;font-weight:bold;color:${C.on};">${esc(BRAND)}</div><div lang="az" style="${SANS}font-size:12px;line-height:18px;letter-spacing:2px;color:${C.gold2};">${esc(MOTTO)}</div></td>
</tr></table>
</td></tr>
<tr><td class="pad" bgcolor="${C.on}" style="background-color:${C.on};padding:32px 32px 16px;">
<h1 style="margin:0 0 16px;${SERIF}font-size:28px;line-height:35px;font-weight:bold;color:${C.ink};">${esc(w.title)}</h1>
${w.body.map((s) => p(esc(s))).join("\n")}${action}
${terms}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 16px;"><tr>
<td bgcolor="${C.paper}" style="background-color:${C.paper};border-left:4px solid ${C.gold};padding:14px 16px;${SANS}font-size:15px;line-height:23px;color:${C.ink};">${esc(w.not_you)}</td>
</tr></table>
</td></tr>
<tr><td class="pad" align="center" bgcolor="${C.on}" style="background-color:${C.on};padding:18px 32px 24px;border-top:1px solid ${C.line};border-radius:0 0 12px 12px;${SANS}font-size:13px;line-height:20px;color:${C.muted};">${esc(BRAND)}<br><a href="${esc(site)}" style="color:${C.pom};text-decoration:underline;">${esc(host)}</a></td></tr>
</table>
</td></tr></table>
</body>
</html>
`;
  return { subject, html, text };
}
