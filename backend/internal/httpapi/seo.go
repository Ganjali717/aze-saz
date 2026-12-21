package httpapi

import (
	"encoding/xml"
	"net/http"
	"strings"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
)

// robots answers /robots.txt. Only production is indexed; development and
// staging tell every crawler to stay away (staging.goycheashig.az must not
// compete with the real site in search results).
func (a *api) robots(w http.ResponseWriter, _ *http.Request) {
	var b strings.Builder
	b.WriteString("User-agent: *\n")
	if a.opts.Env == config.EnvProduction {
		b.WriteString("Allow: /\nDisallow: /api/\nDisallow: /redaksiya\n\n")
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
	URLs    []sitemapEl `xml:"url"`
}

type sitemapEl struct {
	Loc     string `xml:"loc"`
	LastMod string `xml:"lastmod,omitempty"`
}

// sitemap answers /sitemap.xml: every public page with absolute URLs on
// BASE_URL.
func (a *api) sitemap(w http.ResponseWriter, r *http.Request) {
	urls, err := a.catalog.Sitemap(r.Context())
	if err != nil {
		fail(w, r, err)
		return
	}
	set := urlset{NS: "http://www.sitemaps.org/schemas/sitemap/0.9", URLs: make([]sitemapEl, 0, len(urls))}
	for _, u := range urls {
		el := sitemapEl{Loc: a.opts.BaseURL + u.Path}
		if !u.LastMod.IsZero() {
			el.LastMod = u.LastMod.UTC().Format("2006-01-02")
		}
		set.URLs = append(set.URLs, el)
	}
	out, err := xml.MarshalIndent(set, "", "  ")
	if err != nil {
		fail(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=3600")
	_, _ = w.Write([]byte(xml.Header))
	_, _ = w.Write(out)
}
