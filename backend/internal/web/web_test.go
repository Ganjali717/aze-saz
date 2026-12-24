package web

import (
	"compress/gzip"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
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

func newSite(t *testing.T) *Site {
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
	rec := get(newSite(t), "/")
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
	s := newSite(t)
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
	s := newSite(t)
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
	b := get(newSite(t), "/").Body.String()
	if strings.Contains(b, "assets/index-1.css") {
		t.Error("entry CSS linked again by the route head")
	}
	if strings.Contains(b, `modulepreload" crossorigin href="/assets/index-1.js"`) {
		t.Error("entry chunk modulepreloaded")
	}
}

// The API serves dist with no proxy in front (local demo, CI): text assets
// and the HTML go out gzipped when the client asks, raw otherwise.
func TestBuiltPagesInHead(t *testing.T) {
	s := newSite(t)
	if strings.Contains(get(s, "/").Body.String(), "theme.css") {
		t.Fatal("theme linked without one")
	}
	s.Theme = func(context.Context) Built { return Built{Theme: 3, Pages: []string{"home", "s/fond"}} }
	b := get(s, "/").Body.String()
	for _, want := range []string{`href="/theme.css?v=3"`, `<meta name="built-pages" content="home s/fond" />`} {
		if !strings.Contains(b, want) {
			t.Errorf("no %s", want)
		}
	}
	// The office keeps its own look whatever theme is on.
	if strings.Contains(get(s, "/cms").Body.String(), "theme.css") {
		t.Error("the theme reaches the CMS")
	}
}

func TestGzip(t *testing.T) {
	d := dist(t)
	big := strings.Repeat("console.log('saz');\n", 200)
	if err := os.WriteFile(filepath.Join(d, "assets", "big-1.js"), []byte(big), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(d, "assets", "worker-1.mjs"), []byte(big), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(d, "assets", "saz-1.glb"), []byte(big), 0o600); err != nil {
		t.Fatal(err)
	}
	s, err := New(d, "https://example.az", nil)
	if err != nil {
		t.Fatal(err)
	}
	req := func(p, enc string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		r := httptest.NewRequest("GET", p, nil)
		if enc != "" {
			r.Header.Set("Accept-Encoding", enc)
		}
		s.ServeHTTP(rec, r)
		return rec
	}
	rec := req("/assets/big-1.js", "gzip, br")
	if rec.Header().Get("Content-Encoding") != "gzip" || !strings.Contains(rec.Header().Get("Content-Type"), "javascript") {
		t.Fatalf("js not gzipped: %v", rec.Header())
	}
	zr, err := gzip.NewReader(rec.Body)
	if err != nil {
		t.Fatal(err)
	}
	if got, _ := io.ReadAll(zr); string(got) != big {
		t.Error("gzip body differs from the file")
	}
	if rec := req("/assets/big-1.js", ""); rec.Header().Get("Content-Encoding") != "" || rec.Body.String() != big {
		t.Error("raw body expected without Accept-Encoding")
	}
	if rec := req("/assets/big-1.js", "gzip;q=0"); rec.Header().Get("Content-Encoding") != "" {
		t.Error("gzip;q=0 must not be gzipped")
	}
	// The model of the saz: its numbers compress by half.
	if rec := req("/assets/saz-1.glb", "gzip"); rec.Header().Get("Content-Encoding") != "gzip" || rec.Header().Get("Content-Type") != "model/gltf-binary" {
		t.Errorf("glb: %v", rec.Header())
	}
	// The worker of the map: a browser runs a module only as JavaScript.
	for _, enc := range []string{"gzip", ""} {
		if rec := req("/assets/worker-1.mjs", enc); rec.Header().Get("Content-Encoding") != enc || !strings.HasPrefix(rec.Header().Get("Content-Type"), "text/javascript") {
			t.Errorf("mjs %q: %v", enc, rec.Header())
		}
	}
	if rec := req("/", "gzip"); rec.Header().Get("Content-Encoding") != "gzip" || rec.Header().Get("Vary") != "Accept-Encoding" {
		t.Errorf("html not gzipped: %v", rec.Header())
	}
	if _, ok := s.cur.Load().gz["/.vite/manifest.json"]; ok {
		t.Error("dot directory precompressed")
	}
}

// Route.Fonts preload the faces of the route's LCP text on that route only;
// a font the build no longer has stops the start.
func TestRouteFonts(t *testing.T) {
	d := dist(t)
	for _, n := range []string{"serif-az-600-normal-Ab1-cD2e.woff2", "serif-az-600-normal-extra-Zz9xY1q.woff2"} {
		if err := os.WriteFile(filepath.Join(d, "assets", n), []byte("wOF2"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	routes := []Route{
		{Pattern: "/", Module: "src/pages/HomePage.tsx", Fonts: []string{"serif-az-600-normal"}},
		{Pattern: "/ashiq/{slug}", Module: "src/pages/AshiqPage.tsx", Head: func(context.Context, map[string]string) (Head, bool) { return Head{Title: "A"}, true }},
	}
	s, err := New(d, "https://example.az", routes)
	if err != nil {
		t.Fatal(err)
	}
	want := `<link rel="preload" as="font" type="font/woff2" crossorigin href="/assets/serif-az-600-normal-Ab1-cD2e.woff2" />`
	if b := get(s, "/").Body.String(); !strings.Contains(b, want) || strings.Contains(b, "extra-Zz9xY1q") {
		t.Errorf("home font preload wrong:\n%s", b)
	}
	if b := get(s, "/ashiq/x").Body.String(); strings.Contains(b, `as="font"`) {
		t.Error("font preloaded on another route")
	}
	routes[0].Fonts = []string{"gone-700-normal"}
	if _, err := New(d, "https://example.az", routes); err == nil {
		t.Error("missing font accepted")
	}
}

// A rebuild of dist while the API runs is picked up; a broken one is not.
func TestReloadsNewBuild(t *testing.T) {
	d := dist(t)
	s, err := New(d, "https://example.az", nil)
	if err != nil {
		t.Fatal(err)
	}
	idx := filepath.Join(d, "index.html")
	raw, err := os.ReadFile(idx)
	if err != nil {
		t.Fatal(err)
	}
	write := func(b []byte, at time.Time) {
		if err := os.WriteFile(idx, b, 0o600); err != nil {
			t.Fatal(err)
		}
		if err := os.Chtimes(idx, at, at); err != nil {
			t.Fatal(err)
		}
		s.mu.Lock()
		s.checked = time.Time{}
		s.mu.Unlock()
	}
	write([]byte(strings.Replace(string(raw), "</head>", `<meta name="build" content="two" /></head>`, 1)), time.Now().Add(time.Minute))
	if b := get(s, "/").Body.String(); !strings.Contains(b, `content="two"`) {
		t.Fatal("new build not served")
	}
	write([]byte("broken"), time.Now().Add(2*time.Minute))
	if b := get(s, "/").Body.String(); !strings.Contains(b, `content="two"`) {
		t.Fatal("broken build replaced the working one")
	}
}

// The heading of the page is in the HTML itself: it is seen before the
// scripts have come.
func TestFirstPaint(t *testing.T) {
	first := func(f *First) Resolver {
		return func(context.Context, map[string]string) (Head, bool) { return Head{Title: "x", First: f}, true }
	}
	s, err := New(dist(t), "https://example.az", []Route{
		{Pattern: "/", Module: "src/pages/HomePage.tsx", Head: first(&First{Page: "home", Hero: true, Heading: "Hər havanın *bir* <b>hekayəsi</b>", Lead: "9 aşıq & 1 hava"})},
		{Pattern: "/ashiqlar", Head: first(&First{Page: "ashiqs", Heading: "Aşıqlar", Lead: "Ada & kəndə görə"})},
		{Pattern: "/cms", Head: first(nil)},
	})
	if err != nil {
		t.Fatal(err)
	}
	get := func(path string, built Built) string {
		r := httptest.NewRequest(http.MethodGet, path, nil)
		r = r.WithContext(context.WithValue(r.Context(), themeKey{}, built))
		w := httptest.NewRecorder()
		s.ServeHTTP(w, r)
		return w.Body.String()
	}
	if b := get("/", Built{}); !strings.Contains(b, `<h1>Hər havanın <em>bir</em> &lt;b&gt;hekayəsi&lt;/b&gt;</h1><p class="lead">9 aşıq &amp; 1 hava</p></div></div></div></div><div id="root"></div>`) {
		t.Errorf("home: %s", b)
	}
	if b := get("/ashiqlar", Built{}); !strings.Contains(b, `<h1>Aşıqlar</h1><p class="phead-lead">Ada &amp; kəndə görə</p>`) {
		t.Errorf("list: %s", b)
	}
	for what, b := range map[string]string{
		"a page built by the owner": get("/ashiqlar", Built{Pages: []string{"ashiqs"}}),
		"another language":          get("/ashiqlar?lang=ru", Built{}),
		"the office":                get("/cms", Built{}),
	} {
		if strings.Contains(b, `id="first"`) {
			t.Errorf("%s must open by itself", what)
		}
	}
}
