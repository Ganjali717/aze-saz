package web

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func dist(t *testing.T) string {
	t.Helper()
	d := t.TempDir()
	must := func(p, s string) {
		if err := os.MkdirAll(filepath.Dir(filepath.Join(d, p)), 0o750); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(d, p), []byte(s), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	must("index.html", `<!doctype html><html><head><meta charset="utf-8" /><title>Brand X — Tagline</title><script type="module" src="/assets/index-1.js"></script></head><body><div id="root"></div></body></html>`)
	must("assets/index-1.js", "console.log(1)")
	must(".vite/manifest.json", `{
 "index.html": {"file": "assets/index-1.js", "isEntry": true, "imports": ["_shared.js"], "css": ["assets/index-1.css"]},
 "_shared.js": {"file": "assets/shared-1.js"},
 "src/pages/HomePage.tsx": {"file": "assets/HomePage-1.js", "isDynamicEntry": true, "imports": ["_shared.js", "index.html"], "css": ["assets/HomePage-1.css"], "assets": ["assets/saz-940-abc.webp"]},
 "src/pages/AshiqPage.tsx": {"file": "assets/AshiqPage-1.js", "isDynamicEntry": true, "imports": ["_shared.js", "_tabs.js"]},
 "_tabs.js": {"file": "assets/tabs-1.js"}
}`)
	return d
}

func site(t *testing.T) *Site {
	s, err := New(dist(t), "https://example.az", []Route{
		{Pattern: "/", Module: "src/pages/HomePage.tsx"},
		{Pattern: "/ashiq/{slug}", Module: "src/pages/AshiqPage.tsx", Head: func(_ context.Context, p map[string]string) (Head, bool) {
			if p["slug"] != "elesger" {
				return Head{}, false
			}
			return Head{Title: "Aşıq <Ələsgər>", Description: "Ustad"}, true
		}},
	})
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func get(s *Site, p string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	s.ServeHTTP(rec, httptest.NewRequest("GET", p, nil))
	return rec
}

func TestHomeHead(t *testing.T) {
	rec := get(site(t), "/")
	b := rec.Body.String()
	for _, want := range []string{"<title>Brand X</title>", `rel="preload" as="image" href="/assets/saz-940-abc.webp"`, `href="/assets/HomePage-1.js"`, `href="/assets/HomePage-1.css"`, `rel="canonical" href="https://example.az/"`} {
		if !strings.Contains(b, want) {
			t.Errorf("home lacks %s", want)
		}
	}
	if strings.Count(b, "<title>") != 1 {
		t.Error("title duplicated")
	}
	if strings.Contains(b, "assets/shared-1.js\" />") {
		t.Error("entry imports preloaded twice")
	}
}

func TestDetailHeadEscapedNoHeroAnd404(t *testing.T) {
	s := site(t)
	b := get(s, "/ashiq/elesger").Body.String()
	if !strings.Contains(b, "<title>Aşıq &lt;Ələsgər&gt; — Brand X</title>") || !strings.Contains(b, `content="Ustad"`) {
		t.Fatalf("head: %s", b)
	}
	if strings.Contains(b, "saz-940") {
		t.Error("hero preloaded outside the home page")
	}
	if !strings.Contains(b, "AshiqPage-1.js") || !strings.Contains(b, "tabs-1.js") {
		t.Error("route chunk or its import not preloaded")
	}
	rec := get(s, "/ashiq/nobody")
	if rec.Code != http.StatusNotFound || !strings.Contains(rec.Body.String(), `content="noindex"`) {
		t.Fatalf("unknown slug: %d", rec.Code)
	}
	if rec := get(s, "/no/such/route"); rec.Code != http.StatusNotFound {
		t.Fatalf("unknown route: %d", rec.Code)
	}
}

func TestStaticFilesAndTraversal(t *testing.T) {
	s := site(t)
	rec := get(s, "/assets/index-1.js")
	if rec.Code != 200 || !strings.Contains(rec.Header().Get("Cache-Control"), "immutable") {
		t.Fatalf("asset: %d %s", rec.Code, rec.Header().Get("Cache-Control"))
	}
	if rec := get(s, "/.vite/manifest.json"); strings.Contains(rec.Body.String(), "isEntry") {
		t.Fatal("build manifest served")
	}
	for _, p := range []string{"/../go.mod", "/.vite/../../etc/passwd", "/assets/../../index.html"} {
		rec := get(s, p)
		if strings.Contains(rec.Body.String(), "module ") {
			t.Fatalf("%s escaped dist", p)
		}
	}
}

// The page imports the entry (as Vite's real manifest does): the entry's CSS
// is already in index.html and must not be linked again after the page's own,
// which would flip the cascade (found by the M2.9 Playwright run).
func TestEntryCSSNotRelinked(t *testing.T) {
	b := get(site(t), "/").Body.String()
	if strings.Contains(b, "assets/index-1.css") {
		t.Error("entry CSS linked again by the route head")
	}
	if strings.Contains(b, `modulepreload" crossorigin href="/assets/index-1.js"`) {
		t.Error("entry chunk modulepreloaded")
	}
}
