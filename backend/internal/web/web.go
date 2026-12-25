// Package web serves the built SPA (frontend/dist) with a head rendered per
// route (ARCHITECTURE §9, EM M4 «per-route head»): title, description,
// canonical and Open Graph from the data, the route's own JS chunk and CSS
// as preloads, and the hero image preload on the home page only.
package web

import (
	"bytes"
	"cmp"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io/fs"
	"mime"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// chunk is one entry of Vite's build manifest (.vite/manifest.json).
type chunk struct {
	File           string   `json:"file"`
	CSS            []string `json:"css"`
	Imports        []string `json:"imports"`
	Assets         []string `json:"assets"`
	IsEntry        bool     `json:"isEntry"`
	IsDynamicEntry bool     `json:"isDynamicEntry"`
}

// Head is what a route puts into <head>.
type Head struct {
	Title       string // without the brand; "" on the home page
	Description string
	Image       string // absolute og:image, optional
	NoIndex     bool
	// First is what the page shows at once, before the scripts have come;
	// nil: nothing.
	First *First
}

// First is the dark top of a page as the frontend draws it: its heading and
// the line under it. The frontend takes it away when its own is there
// (src/app/firstPaint.ts).
type First struct {
	Page string // name of the page in the site builder; "" when it has none
	Hero bool   // the look of the home page
	// Heading may have one *part* in italics.
	Heading, Lead string
}

// Resolver finds the head of a route; ok=false falls back to the default.
type Resolver func(ctx context.Context, params map[string]string) (Head, bool)

// Route maps a URL pattern to its page module and head.
type Route struct {
	Pattern string // "/ashiq/{slug}", "/" …
	Module  string // "src/pages/AshiqPage.tsx"
	Head    Resolver
	// Fonts are file-name prefixes in dist/assets ("cormorant-garamond-az-600-normal")
	// preloaded on this route: the faces of its LCP text, which the browser
	// would otherwise discover only after the page has rendered.
	Fonts []string
}

// Built is what the owner has published in the site builder: the version of
// the theme (0 = none) and the names of the built pages. The page needs both
// before its first paint, or it would show the built-in look first.
type Built struct {
	Theme int
	Pages []string
}

// ThemeFunc returns what is published now.
type ThemeFunc func(ctx context.Context) Built

type themeKey struct{}

// site is one loaded build of dist.
type site struct {
	dir      string
	files    http.Handler
	before   string // index.html up to </head>
	after    string // from </head>
	brand    string // site name, taken from the built <title>
	baseURL  string
	manifest map[string]chunk
	routes   []compiled
	entry    chunk
	hero     string // home hero image, preloaded on "/" only
	// gz holds gzip copies of the text files of dist, made once at start:
	// the API serves dist directly (local demo, CI), with no proxy in front
	// to compress it.
	gz map[string][]byte
	// fonts are the resolved Route.Fonts, by the route's module.
	fonts map[string][]string
}

// compressible are the text types worth gzipping (fonts and images are
// compressed already).
var compressible = map[string]bool{".js": true, ".mjs": true, ".css": true, ".svg": true, ".json": true, ".webmanifest": true, ".glb": true, ".txt": true, ".xml": true}

func acceptsGzip(r *http.Request) bool {
	for _, part := range strings.Split(r.Header.Get("Accept-Encoding"), ",") {
		enc, q, _ := strings.Cut(strings.TrimSpace(part), ";")
		if strings.EqualFold(strings.TrimSpace(enc), "gzip") && strings.ReplaceAll(q, " ", "") != "q=0" {
			return true
		}
	}
	return false
}

func gzipBytes(b []byte) []byte {
	var out bytes.Buffer
	zw, _ := gzip.NewWriterLevel(&out, gzip.BestCompression) // level is valid: no error
	_, _ = zw.Write(b)
	_ = zw.Close()
	return out.Bytes()
}

// readIn and statIn open WEB_DIR as an os.Root: a name can never reach a
// file outside it (no ../, no symlink escape).
func readIn(dir, name string) ([]byte, error) {
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, err
	}
	defer func() { _ = root.Close() }()
	return root.ReadFile(name)
}

func statIn(dir, name string) (os.FileInfo, error) {
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, err
	}
	defer func() { _ = root.Close() }()
	return root.Stat(name)
}

// precompress gzips every compressible file of dir over 1 KB, keyed by its
// URL path. Dot directories (.vite) are skipped: they are never served.
func precompress(dir string) (map[string][]byte, error) {
	out := map[string][]byte{}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, err
	}
	defer func() { _ = root.Close() }()
	fsys := root.FS() // reads cannot leave WEB_DIR
	err = fs.WalkDir(fsys, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if p != "." && strings.HasPrefix(d.Name(), ".") {
				return fs.SkipDir
			}
			return nil
		}
		if !compressible[path.Ext(p)] || strings.HasPrefix(d.Name(), ".") {
			return nil
		}
		raw, err := fs.ReadFile(fsys, p)
		if err != nil {
			return err
		}
		if len(raw) > 1024 {
			out["/"+p] = gzipBytes(raw)
		}
		return nil
	})
	return out, err
}

type compiled struct {
	re     *regexp.Regexp
	names  []string
	route  Route
	static bool
}

var placeholder = regexp.MustCompile(`\{(\w+)\}`)

// load reads one build of dist (index.html and the Vite manifest).
func load(dir, baseURL string, routes []Route) (*site, error) {
	raw, err := readIn(dir, "index.html")
	if err != nil {
		return nil, fmt.Errorf("web: %w", err)
	}
	idx := string(raw)
	i := strings.Index(idx, "</head>")
	if i < 0 {
		return nil, errors.New("web: index.html has no </head>")
	}
	s := &site{dir: dir, files: http.FileServer(http.Dir(dir)), before: idx[:i], after: idx[i:], baseURL: strings.TrimRight(baseURL, "/")}
	if m := regexp.MustCompile(`<title>([^<]*)</title>`).FindStringSubmatch(idx); m != nil {
		s.brand = strings.TrimSpace(strings.SplitN(html.UnescapeString(m[1]), " — ", 2)[0])
		s.before = strings.Replace(s.before, m[0], "", 1)
	}
	if s.gz, err = precompress(dir); err != nil {
		return nil, fmt.Errorf("web: %w", err)
	}
	mraw, err := readIn(dir, ".vite/manifest.json")
	if err != nil {
		return nil, fmt.Errorf("web: build manifest: %w (vite build.manifest must be on)", err)
	}
	if err := json.Unmarshal(mraw, &s.manifest); err != nil {
		return nil, fmt.Errorf("web: build manifest: %w", err)
	}
	for _, c := range s.manifest {
		if c.IsEntry {
			s.entry = c
		}
		for _, a := range c.Assets {
			if strings.Contains(path.Base(a), "saz-940-") {
				s.hero = a
			}
		}
	}
	for _, r := range routes {
		var names []string
		pat := regexp.QuoteMeta(r.Pattern)
		pat = strings.ReplaceAll(pat, `\{`, "{")
		pat = strings.ReplaceAll(pat, `\}`, "}")
		pat = placeholder.ReplaceAllStringFunc(pat, func(m string) string {
			names = append(names, m[1:len(m)-1])
			return `([^/]+)`
		})
		for _, prefix := range r.Fonts {
			f, err := findAsset(dir, prefix)
			if err != nil {
				return nil, err
			}
			if s.fonts == nil {
				s.fonts = map[string][]string{}
			}
			s.fonts[r.Module] = append(s.fonts[r.Module], f)
		}
		s.routes = append(s.routes, compiled{re: regexp.MustCompile("^" + pat + "/?$"), names: names, route: r, static: len(names) == 0})
	}
	return s, nil
}

// ServeHTTP serves a file of dist when it exists, otherwise index.html with
// the head of the route.
func (s *site) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	p := path.Clean("/" + r.URL.Path)
	hidden := strings.Contains(p, "/.") // .vite/manifest.json and other dotfiles
	if p != "/" && p != "/index.html" && !hidden {
		if info, err := fs.Stat(os.DirFS(s.dir), strings.TrimPrefix(p, "/")); err == nil && !info.IsDir() {
			if strings.HasPrefix(p, "/assets/") {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			} else {
				w.Header().Set("Cache-Control", "public, max-age=3600")
			}
			w.Header().Set("X-Content-Type-Options", "nosniff")
			if z, ok := s.gz[p]; ok {
				w.Header().Add("Vary", "Accept-Encoding")
				if acceptsGzip(r) && r.Header.Get("Range") == "" {
					ct := mime.TypeByExtension(path.Ext(p))
					if path.Ext(p) == ".webmanifest" {
						ct = "application/manifest+json"
					}
					if path.Ext(p) == ".glb" {
						ct = "model/gltf-binary"
					}
					w.Header().Set("Content-Type", ct)
					w.Header().Set("Content-Encoding", "gzip")
					w.Header().Set("Content-Length", strconv.Itoa(len(z)))
					if r.Method == http.MethodGet {
						_, _ = w.Write(z)
					}
					return
				}
			}
			s.files.ServeHTTP(w, r)
			return
		}
	}
	if to, code := moved(p, r.URL.Query()); to != "" {
		http.Redirect(w, r, to, code)
		return
	}
	lang, p := SplitLang(p)
	head, module, status := s.resolve(context.WithValue(r.Context(), langKey{}, lang), p)
	var b bytes.Buffer
	b.WriteString(strings.Replace(s.before, `<html lang="az">`, `<html lang="`+lang+`">`, 1))
	s.writeHead(&b, lang, p, head, module)
	// The CMS keeps its own look.
	if v, ok := r.Context().Value(themeKey{}).(Built); ok && !strings.HasPrefix(p, "/cms") {
		if v.Theme > 0 {
			fmt.Fprintf(&b, "    <link rel=\"stylesheet\" href=\"/theme.css?v=%d\" />\n", v.Theme)
		}
		fmt.Fprintf(&b, "    <meta name=\"built-pages\" content=\"%s\" />\n", html.EscapeString(strings.Join(v.Pages, " ")))
	}
	built, _ := r.Context().Value(themeKey{}).(Built)
	b.WriteString(s.withFirst(head.First, built, lang))
	h := w.Header()
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Cache-Control", "no-cache")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Add("Vary", "Accept-Encoding")
	body := b.Bytes()
	if acceptsGzip(r) {
		body = gzipBytes(body)
		h.Set("Content-Encoding", "gzip")
	}
	h.Set("Content-Length", strconv.Itoa(len(body)))
	w.WriteHeader(status)
	if r.Method == http.MethodGet {
		_, _ = w.Write(body)
	}
}

const rootTag = `<div id="root"></div>`

var emphasis = regexp.MustCompile(`\*([^*]+)\*`)

// withFirst puts the top of the page before the empty root. A page the owner
// has built may open with something else, and the other languages have their
// words in the scripts: those wait as before.
func (s *site) withFirst(f *First, built Built, lang string) string {
	if f == nil || f.Heading == "" || slices.Contains(built.Pages, f.Page) || lang != languages[0] {
		return s.after
	}
	heading := emphasis.ReplaceAllString(html.EscapeString(f.Heading), "<em>$1</em>")
	lead := ""
	if f.Lead != "" {
		lead = `<p class="phead-lead">` + html.EscapeString(f.Lead) + `</p>`
	}
	top := `<div class="phead strung"><div class="wrap"><p class="crumbs">&nbsp;</p><p class="eyebrow">&nbsp;</p><h1>` + heading + `</h1>` + lead + `</div></div>`
	if f.Hero {
		lead = strings.Replace(lead, "phead-lead", "lead", 1)
		top = `<div class="hero strung"><div class="wrap hero-in"><div><h1>` + heading + `</h1>` + lead + `</div></div></div>`
	}
	return strings.Replace(s.after, rootTag, `<div id="first" aria-hidden="true">`+top+`</div>`+rootTag, 1)
}

func (s *site) resolve(ctx context.Context, p string) (Head, string, int) {
	for _, c := range s.routes {
		m := c.re.FindStringSubmatch(p)
		if m == nil {
			continue
		}
		params := map[string]string{}
		for i, n := range c.names {
			params[n] = m[i+1]
		}
		if c.route.Head == nil {
			return Head{}, c.route.Module, http.StatusOK
		}
		h, ok := c.route.Head(ctx, params)
		if !ok && !c.static {
			// An unknown slug: the SPA shows its not-found page; search
			// engines get a real 404.
			return Head{Title: "404", NoIndex: true}, c.route.Module, http.StatusNotFound
		}
		return h, c.route.Module, http.StatusOK
	}
	return Head{Title: "404", NoIndex: true}, "src/pages/NotFoundPage.tsx", http.StatusNotFound
}

// shareImage is frontend/public/share.jpg, 1200×630.
const shareImage = "/share.jpg"

func (s *site) writeHead(b *bytes.Buffer, lang, p string, h Head, module string) {
	esc := html.EscapeString
	title := s.brand
	if h.Title != "" {
		title = h.Title + " — " + s.brand
	}
	fmt.Fprintf(b, "    <title>%s</title>\n", esc(title))
	if h.Description != "" {
		fmt.Fprintf(b, "    <meta name=\"description\" content=\"%s\" />\n", esc(h.Description))
		fmt.Fprintf(b, "    <meta property=\"og:description\" content=\"%s\" />\n", esc(h.Description))
	}
	fmt.Fprintf(b, "    <meta property=\"og:title\" content=\"%s\" />\n", esc(title))
	fmt.Fprintf(b, "    <meta property=\"og:site_name\" content=\"%s\" />\n", esc(s.brand))
	address := func(lang string) string { return esc(s.baseURL + InLang(lang, p)) }
	fmt.Fprintf(b, "    <link rel=\"canonical\" href=\"%s\" />\n", address(lang))
	fmt.Fprintf(b, "    <meta property=\"og:url\" content=\"%s\" />\n", address(lang))
	fmt.Fprintf(b, "    <meta property=\"og:locale\" content=\"%s\" />\n", locales[lang])
	if !h.NoIndex {
		for _, l := range languages {
			fmt.Fprintf(b, "    <link rel=\"alternate\" hreflang=\"%s\" href=\"%s\" />\n", l, address(l))
		}
		fmt.Fprintf(b, "    <link rel=\"alternate\" hreflang=\"x-default\" href=\"%s\" />\n", address(languages[0]))
	}
	// Every link has a picture (QA #229): the page's own or that of the site.
	fmt.Fprintf(b, "    <meta property=\"og:image\" content=\"%s\" />\n", esc(cmp.Or(h.Image, s.baseURL+shareImage)))
	b.WriteString("    <meta name=\"twitter:card\" content=\"summary_large_image\" />\n")
	if h.NoIndex {
		b.WriteString("    <meta name=\"robots\" content=\"noindex\" />\n")
	}
	for _, f := range s.fonts[module] {
		fmt.Fprintf(b, "    <link rel=\"preload\" as=\"font\" type=\"font/woff2\" crossorigin href=\"/%s\" />\n", esc(f))
	}
	if p == "/" && s.hero != "" {
		fmt.Fprintf(b, "    <link rel=\"preload\" as=\"image\" href=\"/%s\" fetchpriority=\"high\" />\n", esc(s.hero))
	}
	// The page's chunk, its imports and its CSS start with the entry
	// instead of after it (one round trip less to the first paint).
	seen := map[string]bool{}
	for _, f := range s.entry.Imports {
		seen[f] = true
	}
	var walk func(key string)
	walk = func(key string) {
		if seen[key] {
			return
		}
		seen[key] = true
		c, ok := s.manifest[key]
		// The entry and its CSS are already in index.html; linking its CSS
		// again after the page's would flip the cascade.
		if !ok || c.IsEntry {
			return
		}
		// Dependencies first, as Vite loads them: a page's own CSS must come
		// after the shared CSS it overrides.
		for _, imp := range c.Imports {
			walk(imp)
		}
		fmt.Fprintf(b, "    <link rel=\"modulepreload\" crossorigin href=\"/%s\" />\n", esc(c.File))
		for _, css := range c.CSS {
			fmt.Fprintf(b, "    <link rel=\"stylesheet\" crossorigin href=\"/%s\" />\n", esc(css))
		}
	}
	if module != "" {
		walk(module)
	}
}

// findAsset returns "assets/<name>" of the one woff2 in dist/assets whose name
// starts with prefix followed by the content hash. A route that names a font
// the build no longer has fails at start, not silently.
func findAsset(dir, prefix string) (string, error) {
	entries, err := os.ReadDir(filepath.Join(dir, "assets"))
	if err != nil {
		return "", fmt.Errorf("web: %w", err)
	}
	// Vite's content hash: 8 characters of base64url (it may hold "-").
	re := regexp.MustCompile("^" + regexp.QuoteMeta(prefix) + `-[A-Za-z0-9_-]{8}\.woff2$`)
	var found []string
	for _, e := range entries {
		n := e.Name()
		if re.MatchString(n) {
			found = append(found, "assets/"+n)
		}
	}
	if len(found) != 1 {
		return "", fmt.Errorf("web: font %q: %d files in dist/assets, want 1", prefix, len(found))
	}
	return found[0], nil
}

// Site serves dist with per-route heads. A new build of dist (the compose
// service "site" rebuilds it on every `up` while the API keeps running) is
// picked up on the next request: index.html is checked at most once a
// second, and a build that fails to load leaves the previous one serving.
type Site struct {
	// Theme is asked on every page; nil = never a theme.
	Theme        ThemeFunc
	dir, baseURL string
	routes       []Route
	cur          atomic.Pointer[site]
	mu           sync.Mutex
	stamp        time.Time // mtime of the loaded index.html
	checked      time.Time
}

// New loads dist (index.html and the Vite manifest).
func New(dir, baseURL string, routes []Route) (*Site, error) {
	st, err := statIn(dir, "index.html")
	if err != nil {
		return nil, fmt.Errorf("web: %w", err)
	}
	cur, err := load(dir, baseURL, routes)
	if err != nil {
		return nil, err
	}
	s := &Site{dir: dir, baseURL: baseURL, routes: routes, stamp: st.ModTime(), checked: time.Now()}
	s.cur.Store(cur)
	return s, nil
}

func (s *Site) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	s.refresh()
	if s.Theme != nil {
		r = r.WithContext(context.WithValue(r.Context(), themeKey{}, s.Theme(r.Context())))
	}
	s.cur.Load().ServeHTTP(w, r)
}

func (s *Site) refresh() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if time.Since(s.checked) < time.Second {
		return
	}
	s.checked = time.Now()
	st, err := statIn(s.dir, "index.html")
	if err != nil || st.ModTime().Equal(s.stamp) {
		return
	}
	next, err := load(s.dir, s.baseURL, s.routes)
	if err != nil {
		return // half-written build: keep serving the previous one
	}
	s.cur.Store(next)
	s.stamp = st.ModTime()
}
