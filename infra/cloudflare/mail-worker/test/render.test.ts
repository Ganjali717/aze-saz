import { readFileSync } from "node:fs";
import { parse, type DefaultTreeAdapterTypes as T, type ParserError } from "parse5";
import { describe, expect, it } from "vitest";
import { LANGS, TEMPLATES, WORDS, type Letter } from "../src/letter";
import { esc, render } from "../src/render";

const SITE = "https://portal.example";
const TOKEN = "t".repeat(43);
const all = TEMPLATES.flatMap((template) => LANGS.map((lang) => ({ name: `${template} ${lang}`, letter: { template, lang, to: "redaktor@example.org", ...(template === "reset" ? { token: TOKEN } : {}) } as Letter })));

function read(html: string) {
  const errors: string[] = [];
  const doc = parse(html, { onParseError: (e: ParserError) => errors.push(e.code) });
  const elements: T.Element[] = [];
  const walk = (n: T.Node) => {
    if ("tagName" in n) elements.push(n);
    if ("childNodes" in n) n.childNodes.forEach(walk);
  };
  walk(doc);
  const attr = (e: T.Element, name: string) => e.attrs.find((a) => a.name === name)?.value;
  const text = (n: T.Node): string => ("value" in n ? n.value : "childNodes" in n ? n.childNodes.map(text).join(" ") : "");
  return { errors, elements, attr, text: text(doc) };
}

describe.each(all)("$name", ({ letter }) => {
  const { html, text, subject } = render(letter, SITE);
  const page = read(html);
  const w = WORDS[letter.template][letter.lang];
  const link = letter.template === "reset" ? `${SITE}/cms/reset#${TOKEN}` : letter.template === "totp" ? `${SITE}/cms/login` : null;

  it("is valid HTML with every tag closed", () => {
    expect(page.errors).toEqual([]);
    const open: string[] = [];
    for (const [, end, tag = ""] of html.replace(/<!DOCTYPE html>/, "").matchAll(/<(\/?)([a-z][a-z0-9]*)[^>]*>/g)) {
      if (["meta", "img", "br"].includes(tag)) continue;
      if (end) expect(open.pop()).toBe(tag);
      else open.push(tag);
    }
    expect(open).toEqual([]);
  });

  it("links to our site only and loads only its mark", () => {
    const links = page.elements.flatMap((e) => { const h = page.attr(e, "href"); return h === undefined ? [] : [h]; });
    expect(links).toEqual(link ? [link, link, SITE] : [SITE]);
    expect(page.elements.flatMap((e) => page.attr(e, "src") ?? [])).toEqual([`${SITE}/brand/mail-logo.png`]);
    for (const m of (html + text).matchAll(/[a-z]+:\/\/[^\s"<]*/g)) expect(m[0].startsWith(SITE), m[0]).toBe(true);
    expect(html).not.toMatch(/url\(|@import|<script|<link|<form|<iframe|\son[a-z]+=/i);
  });

  it("is in one language, in the subject too", () => {
    expect(page.attr(page.elements.find((e) => e.tagName === "html") as T.Element, "lang")).toBe(letter.lang);
    expect(subject).toBe(`Göyçə Aşıq Məktəbi: ${w.subject}`);
    for (const other of LANGS.filter((l) => l !== letter.lang)) for (const s of [html, text]) expect(s).not.toContain(esc(WORDS[letter.template][other].not_you));
  });

  it("says the same as text", () => {
    for (const s of [...w.body, w.terms, w.not_you, link].filter((x) => x !== undefined && x !== null)) {
      expect(text).toContain(s);
      expect(page.text).toContain(s);
    }
    expect(text).not.toMatch(/<[a-z]/);
    expect(page.text).toContain("SÖZ · SAZ · YADDAŞ");
    if (w.button) expect(page.text).toContain(w.button);
  });

  it("stays readable without pictures", () => {
    const img = page.elements.find((e) => e.tagName === "img") as T.Element;
    expect(page.attr(img, "alt")).toBeTruthy();
    expect([page.attr(img, "width"), page.attr(img, "height")]).toEqual(["56", "56"]);
  });
});

it("the reset letter says how long the link lives", () => {
  expect(render(all[0]?.letter as Letter, SITE).text).toContain("30 dəqiqə və yalnız bir dəfə");
});

it("escapes what is put in", () => {
  expect(esc(`<a href="x" id='y'>&`)).toBe("&lt;a href=&quot;x&quot; id=&#39;y&#39;&gt;&amp;");
  const bad = render({ template: "reset", lang: "az", to: "a@example.org", token: `"><script>x</script>` }, SITE).html;
  expect(bad).not.toContain("<script>");
  expect(read(bad).errors).toEqual([]);
});

it("has the words of the api", () => {
  expect(readFileSync("src/letters.json", "utf8")).toBe(readFileSync("../../../backend/internal/cms/letters.json", "utf8"));
});
