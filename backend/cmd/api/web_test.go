package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/seed"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/memory"
)

// An editor's SEO override wins over the generated head of a detail page;
// other pages keep theirs.
func TestWebHeadSEOOverride(t *testing.T) {
	d := t.TempDir()
	write := func(p, s string) {
		if err := os.MkdirAll(filepath.Dir(filepath.Join(d, p)), 0o750); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(d, p), []byte(s), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write("index.html", `<!doctype html><html><head><title>Göyçə Aşıq Məktəbi</title></head><body></body></html>`)
	write(".vite/manifest.json", `{"index.html": {"file": "assets/index-1.js", "isEntry": true}}`)
	write("head.json", `{"havas": "Aşıq havaları", "havas.lead": "Havalar", "description": "Portal"}`)
	write("head.ru.json", `{"havas": "Ашугские хавы"}`)
	for _, f := range []string{"cormorant-garamond-latin-500-normal-Aa1-bB2c", "cormorant-garamond-az-500-normal-Aa1bB2cC", "cormorant-garamond-latin-500-italic-Aa1bB2cD", "cormorant-garamond-az-500-italic-Aa1bB2cE"} {
		write("assets/"+f+".woff2", "wOF2")
	}
	data, err := seed.Load()
	if err != nil {
		t.Fatal(err)
	}
	title, img := "Xüsusi başlıq", "/og/n1.png"
	seoFor := func(_ context.Context, k domain.Kind, slug string) (cms.SEO, bool) {
		if k == domain.KindAshiq && slug == "numune-asiq-1" {
			return cms.SEO{Title: &title, OGImage: &img, NoIndex: true}, true
		}
		return cms.SEO{}, false
	}
	site, err := openWeb(d, "https://goycheashig.az", service.NewCatalog(memory.New(data)), seoFor, func(context.Context, string) (string, string, error) { return "", "", service.ErrNotFound })
	if err != nil {
		t.Fatal(err)
	}
	get := func(p string) string {
		rec := httptest.NewRecorder()
		site.ServeHTTP(rec, httptest.NewRequest("GET", p, nil))
		return rec.Body.String()
	}
	b := get("/ashiq/numune-asiq-1")
	for _, want := range []string{"<title>Xüsusi başlıq — Göyçə Aşıq Məktəbi</title>", `content="https://goycheashig.az/og/n1.png"`, `name="robots" content="noindex`} {
		if !strings.Contains(b, want) {
			t.Errorf("override head lacks %s:\n%s", want, b)
		}
	}
	// In Russian the words of the site, and none of the Azerbaijani ones of the
	// editors; what is not translated stays.
	if b := get("/ru/havalar"); !strings.Contains(b, "<title>Ашугские хавы — ") || !strings.Contains(b, `content="Havalar"`) {
		t.Errorf("a section in Russian:\n%s", b)
	}
	if b := get("/ru/ashiq/numune-asiq-1"); strings.Contains(b, title) || !strings.Contains(b, img) || !strings.Contains(b, "noindex") || strings.Contains(b, "hreflang") {
		t.Errorf("an item in Russian:\n%s", b)
	}
	// QA #229: words instead of codes, a description of its own, a picture.
	seen := map[string]string{}
	descOf := regexp.MustCompile(`name="description" content="([^"]*)"`)
	for _, p := range []string{"/ashiq/numune-asiq-2", "/ashiq/numune-asiq-3", "/yer/kend-a", "/yer/kend-b", "/hava/goyce-gulu"} {
		b := get(p)
		m := descOf.FindStringSubmatch(b)
		if m == nil || m[1] == "" || seen[m[1]] != "" {
			t.Errorf("%s: description %v, the same as %q", p, m, seen[m[1]])
		} else {
			seen[m[1]] = p
		}
		if !strings.Contains(b, `property="og:image" content="https://goycheashig.az/share.jpg"`) {
			t.Errorf("%s has no picture", p)
		}
	}
	poems, err := memory.New(data).Poems().List(context.Background(), store.Query{Visibility: store.PublicOnly})
	if err != nil || len(poems.Items) == 0 {
		t.Fatal(err)
	}
	for _, p := range poems.Items {
		if m := descOf.FindStringSubmatch(get("/seir/" + p.Slug)); m == nil || strings.Contains(m[1], "· "+p.Genre) || !strings.Contains(m[1], " · ") {
			t.Errorf("poem of %s: %v", p.Genre, m)
		}
	}
	if b := get("/ashiq/numune-asiq-2"); !strings.Contains(b, "<title>Nümunə aşıq 2 — ") || strings.Contains(b, "noindex") {
		t.Errorf("other page changed:\n%s", b)
	}
}

// Every page of the sitemap is a page of the server too: one it does not know
// would open in a browser but answer 404 to a search engine.
func TestSitemapPagesHaveRoutes(t *testing.T) {
	d := t.TempDir()
	for p, s := range map[string]string{
		"index.html":          `<!doctype html><html><head><title>X</title></head><body><div id="root"></div></body></html>`,
		".vite/manifest.json": `{"index.html": {"file": "assets/index-1.js", "isEntry": true}}`,
		"assets/cormorant-garamond-latin-500-normal-Aa1-bB2c.woff2": "x", "assets/cormorant-garamond-az-500-normal-Aa1bB2cC.woff2": "x",
		"assets/cormorant-garamond-latin-500-italic-Aa1bB2cD.woff2": "x", "assets/cormorant-garamond-az-500-italic-Aa1bB2cE.woff2": "x",
	} {
		if err := os.MkdirAll(filepath.Dir(filepath.Join(d, p)), 0o750); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(d, p), []byte(s), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	// The titles of the parts of a section come from the real config.
	raw, err := os.ReadFile("../../../frontend/vite.config.ts")
	if err != nil {
		t.Fatal(err)
	}
	titles := map[string]string{}
	for _, m := range regexp.MustCompile(`(?m)^    '?([a-z/.]+)'?: '[^']+',$`).FindAllStringSubmatch(string(raw), -1) {
		titles[m[1]] = "x"
	}
	js, _ := json.Marshal(titles)
	if err := os.WriteFile(filepath.Join(d, "head.json"), js, 0o600); err != nil {
		t.Fatal(err)
	}
	data, err := seed.Load()
	if err != nil {
		t.Fatal(err)
	}
	c := service.NewCatalog(memory.New(data))
	site, err := openWeb(d, "https://goycheashig.az", c, func(context.Context, domain.Kind, string) (cms.SEO, bool) { return cms.SEO{}, false }, func(context.Context, string) (string, string, error) { return "", "", service.ErrNotFound })
	if err != nil {
		t.Fatal(err)
	}
	urls, err := c.Sitemap(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, u := range urls {
		w := httptest.NewRecorder()
		site.ServeHTTP(w, httptest.NewRequest(http.MethodGet, u.Path, nil))
		if w.Code != http.StatusOK {
			t.Errorf("%s: %d", u.Path, w.Code)
		}
	}
}

func TestShareablePicture(t *testing.T) {
	p := &domain.Picture{Srcs: []domain.ImageSrc{{URL: "/m/480.webp", Mime: "image/webp", Width: 480}, {URL: "/m/960.webp", Mime: "image/webp", Width: 960}, {URL: "/m/960.avif", Mime: "image/avif", Width: 1200}, {URL: "/m/big.webp", Mime: "image/webp", Width: 2400}}}
	if got := shareable("https://x.az/", p); got != "https://x.az/m/960.webp" {
		t.Error(got)
	}
	if shareable("https://x.az", nil) != "" || shareable("https://x.az", &domain.Picture{}) != "" {
		t.Error("a picture out of nothing")
	}
}
