package web

import (
	"net/http"
	"strings"
	"testing"
)

func TestSplitLang(t *testing.T) {
	for p, want := range map[string][2]string{
		"/": {"az", "/"}, "/havalar": {"az", "/havalar"}, "/en": {"en", "/"}, "/ru/hava/a": {"ru", "/hava/a"},
		"/entry": {"az", "/entry"}, "/az/havalar": {"az", "/az/havalar"}, "/en/ru": {"en", "/ru"},
	} {
		lang, rest := SplitLang(p)
		if lang != want[0] || rest != want[1] {
			t.Errorf("%s: %s %s", p, lang, rest)
		}
		if lang != "az" && InLang(lang, rest) != p {
			t.Errorf("%s: back to %s", p, InLang(lang, rest))
		}
	}
	if InLang("de", "/a") != "/a" {
		t.Error("an unknown language has an address")
	}
}

// Every page has an address in each language; the page says so itself.
func TestLanguagePages(t *testing.T) {
	s := newSite(t)
	const all = `<link rel="alternate" hreflang="az" href="https://example.az/ashiq/elesger" />
    <link rel="alternate" hreflang="en" href="https://example.az/en/ashiq/elesger" />
    <link rel="alternate" hreflang="ru" href="https://example.az/ru/ashiq/elesger" />
    <link rel="alternate" hreflang="x-default" href="https://example.az/ashiq/elesger" />`
	for lang, p := range map[string]string{"az": "/ashiq/elesger", "en": "/en/ashiq/elesger", "ru": "/ru/ashiq/elesger/"} {
		rec := get(s, p)
		b := rec.Body.String()
		for _, want := range []string{`rel="canonical" href="https://example.az` + InLang(lang, "/ashiq/elesger") + `"`, `og:locale" content="` + locales[lang], all, "AshiqPage-1.js"} {
			if rec.Code != http.StatusOK || !strings.Contains(b, want) {
				t.Errorf("%s: %d, no %s", p, rec.Code, want)
			}
		}
	}
	if b := get(s, "/ru").Body.String(); !strings.Contains(b, `rel="canonical" href="https://example.az/ru"`) || !strings.Contains(b, "saz-940-abc.webp") {
		t.Error("the Russian home page")
	}
	// A page that is not there is so in every language.
	for _, p := range []string{"/ru/ashiq/yox", "/en/yox"} {
		if rec := get(s, p); rec.Code != http.StatusNotFound || strings.Contains(rec.Body.String(), "hreflang") {
			t.Errorf("%s: %d", p, rec.Code)
		}
	}
}

func TestOldLanguageLinks(t *testing.T) {
	s := newSite(t)
	for p, want := range map[string]string{
		"/?lang=ru":                     "/ru",
		"/ashiq/elesger?lang=en&a=1":    "/en/ashiq/elesger?a=1",
		"/ru/ashiq/elesger?lang=az":     "/ashiq/elesger",
		"//evil.example/%0d%0a?lang=ru": "/ru/evil.example/%0D%0A",
	} {
		rec := get(s, p)
		if rec.Code != http.StatusMovedPermanently || rec.Header().Get("Location") != want {
			t.Errorf("%s: %d %s", p, rec.Code, rec.Header().Get("Location"))
		}
	}
	for _, p := range []string{"/", "/ashiq/elesger?lang=de", "/ru/ashiq/elesger"} {
		if rec := get(s, p); rec.Code != http.StatusOK {
			t.Errorf("%s: %d", p, rec.Code)
		}
	}
	// The lock of Cloudflare Access is on /cms: no other door to it.
	for p, want := range map[string]string{"/ru/cms": "/cms", "/en/cms/material?q=1": "/cms/material?q=1"} {
		if rec := get(s, p); rec.Code != http.StatusFound || rec.Header().Get("Location") != want {
			t.Errorf("%s: %d %s", p, rec.Code, rec.Header().Get("Location"))
		}
	}
}
