import { useContext, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { brand } from '../config/brand';
import { inLang } from '../i18n/address';
import { useI18n } from '../i18n/context';
import { languages } from '../i18n/translate';
import { HeadOff } from './headOff';

export interface HeadOptions {
  // Page title without the brand; omitted on the home page.
  title?: string;
  description?: string;
  type?: 'website' | 'article' | 'profile';
  // schema.org object, rendered as one application/ld+json script.
  jsonLd?: Record<string, unknown>;
  noindex?: boolean;
}

function setMeta(attr: 'name' | 'property', key: string, content: string | null) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (content === null) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.append(el);
  }
  el.content = content;
}

function setLink(rel: string, href: string) {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.rel = rel;
    document.head.append(el);
  }
  el.href = href;
}

const LOCALE = { az: 'az_AZ', en: 'en_US', ru: 'ru_RU' } as const;

/** The same page in every language, or none for a page nobody should find. */
function setAlternates(path: string | null) {
  document.head.querySelectorAll('link[rel="alternate"][hreflang]').forEach((x) => { x.remove(); });
  if (path === null) return;
  for (const [hreflang, lang] of [...languages.map((l) => [l, l] as const), ['x-default', 'az'] as const]) {
    const el = document.createElement('link');
    el.rel = 'alternate';
    el.hreflang = hreflang;
    el.href = absoluteUrl(inLang(lang, path));
    document.head.append(el);
  }
}

// Absolute URL on the public origin (brand.siteUrl), never the host the
// page happens to be served from (staging, localhost).
export function absoluteUrl(path: string): string {
  return brand.siteUrl + path;
}

// Sets <title>, description, canonical, Open Graph and JSON-LD for the
// current page. Client-side for now; in M4 the Go server renders the same
// tags into index.html per route (ARCHITECTURE §9).
export function useHead({ title, description, type = 'website', jsonLd, noindex = false }: HeadOptions): void {
  const { pathname } = useLocation(); // without the language
  const { lang } = useI18n();
  const json = jsonLd ? JSON.stringify(jsonLd) : null;
  const off = useContext(HeadOff);
  useEffect(() => {
    if (off) return;
    const fullTitle = title ? `${title} — ${brand.name}` : brand.name;
    const desc = description ?? brand.fullName;
    const url = absoluteUrl(inLang(lang, pathname));
    document.title = fullTitle;
    setMeta('name', 'description', desc);
    setMeta('name', 'robots', noindex ? 'noindex' : null);
    setLink('canonical', url);
    setMeta('property', 'og:title', fullTitle);
    setMeta('property', 'og:description', desc);
    setMeta('property', 'og:url', url);
    setMeta('property', 'og:type', type);
    setMeta('property', 'og:site_name', brand.name);
    setMeta('property', 'og:locale', LOCALE[lang]);
    setAlternates(noindex ? null : pathname);
    setMeta('property', 'og:image', absoluteUrl('/share.jpg'));
    let ld = document.head.querySelector<HTMLScriptElement>('script#ld-json');
    if (json) {
      if (!ld) {
        ld = document.createElement('script');
        ld.id = 'ld-json';
        ld.type = 'application/ld+json';
        document.head.append(ld);
      }
      ld.textContent = json;
    } else {
      ld?.remove();
    }
  }, [title, description, type, json, noindex, pathname, lang, off]);
}

// Short plain description from parts, skipping empty ones.
export function describe(...parts: (string | null | undefined | false)[]): string {
  return parts.filter((p): p is string => Boolean(p)).join(' · ');
}
