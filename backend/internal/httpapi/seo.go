package httpapi

import (
	"context"
	"encoding/xml"
	"maps"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/web"
)

// robots answers /robots.txt. Only production is indexed; development and
// staging tell every crawler to stay away (staging.goycheashig.az must not
// compete with the real site in search results).
func (a *api) robots(w http.ResponseWriter, _ *http.Request) {
	var b strings.Builder
	b.WriteString("User-agent: *\n")
	if a.opts.Env == config.EnvProduction {
		b.WriteString("Allow: /\nDisallow: /api/\nDisallow: /cms\n\n")
		b.WriteString("Sitemap: " + a.opts.BaseURL + "/sitemap.xml\n")
	} else {
		b.WriteString("Disallow: /\n")
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=3600")
	_, _ = w.Write([]byte(b.String()))
}

type urlset struct {
	XMLName xml.Name    `xml:"urlset"`
	NS      string      `xml:"xmlns,attr"`
	XHTML   string      `xml:"xmlns:xhtml,attr"`
	URLs    []sitemapEl `xml:"url"`
}

type sitemapEl struct {
	Loc     string `xml:"loc"`
	LastMod string `xml:"lastmod,omitempty"`
	// The same page in every language, itself included.
	Alternates []alternate `xml:"xhtml:link"`
}

type alternate struct {
	Rel  string `xml:"rel,attr"`
	Lang string `xml:"hreflang,attr"`
	Href string `xml:"href,attr"`
}

// sitemapCache keeps the built sitemap for sitemapTTL; the CMS rebuilds it
// on demand (POST /cms/sitemap/rebuild).
type sitemapCache struct {
	mu    sync.Mutex
	xml   []byte
	count int
	at    time.Time
}

const sitemapTTL = 10 * time.Minute

// buildSitemap renders every public page with absolute URLs on BASE_URL,
// without the pages an editor marked noindex.
func (a *api) buildSitemap(ctx context.Context) ([]byte, int, error) {
	urls, err := a.catalog.Sitemap(ctx)
	if err != nil {
		return nil, 0, err
	}
	hidden := map[string]bool{}
	seo, err := a.cms.AllSEO(ctx)
	if err != nil {
		return nil, 0, err
	}
	for _, e := range seo {
		if p, ok := domain.PublicPath(e.Kind, e.Slug); ok && e.SEO.NoIndex {
			hidden[p] = true
		}
	}
	langs := web.Languages()
	set := urlset{NS: "http://www.sitemaps.org/schemas/sitemap/0.9", XHTML: "http://www.w3.org/1999/xhtml", URLs: make([]sitemapEl, 0, len(langs)*len(urls))}
	// Every page is there once in each language (QA #230).
	add := func(path, lastMod string) {
		links := make([]alternate, 0, len(langs)+1)
		for _, l := range langs {
			links = append(links, alternate{"alternate", l, a.opts.BaseURL + web.InLang(l, path)})
		}
		links = append(links, alternate{"alternate", "x-default", a.opts.BaseURL + path})
		for _, l := range langs {
			set.URLs = append(set.URLs, sitemapEl{Loc: a.opts.BaseURL + web.InLang(l, path), LastMod: lastMod, Alternates: links})
		}
	}
	for _, u := range urls {
		if hidden[u.Path] {
			continue
		}
		mod := ""
		if !u.LastMod.IsZero() {
			mod = u.LastMod.UTC().Format("2006-01-02")
		}
		add(u.Path, mod)
	}
	site, err := a.cms.Public(ctx)
	if err != nil {
		return nil, 0, err
	}
	for _, name := range slices.Sorted(maps.Keys(site.Pages)) {
		if slug, own := strings.CutPrefix(name, "s/"); own {
			add("/sehife/"+slug, "")
		}
	}
	out, err := xml.MarshalIndent(set, "", "  ")
	if err != nil {
		return nil, 0, err
	}
	return append([]byte(xml.Header), out...), len(set.URLs), nil
}

// currentSitemap returns the cached sitemap, rebuilding it when stale or
// when force is set.
func (a *api) currentSitemap(ctx context.Context, force bool) ([]byte, int, time.Time, error) {
	c := &a.sitemaps
	c.mu.Lock()
	defer c.mu.Unlock()
	if force || c.xml == nil || time.Since(c.at) > sitemapTTL {
		b, n, err := a.buildSitemap(ctx)
		if err != nil {
			return nil, 0, time.Time{}, err
		}
		c.xml, c.count, c.at = b, n, time.Now()
	}
	return c.xml, c.count, c.at, nil
}

// sitemap answers /sitemap.xml.
func (a *api) sitemap(w http.ResponseWriter, r *http.Request) {
	b, _, _, err := a.currentSitemap(r.Context(), false)
	if err != nil {
		fail(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=3600")
	_, _ = w.Write(b)
}
