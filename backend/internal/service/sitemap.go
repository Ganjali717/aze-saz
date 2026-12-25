package service

import (
	"context"
	"maps"
	"slices"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// SitemapURL is one public page of the portal for sitemap.xml.
type SitemapURL struct {
	Path    string    // site path, e.g. /ashiq/numune-asiq-1
	LastMod time.Time // zero when unknown
}

// staticPaths are the section pages with their own URL. They mirror the
// frontend route table (frontend/src/app/paths.ts); the editors' login is
// left out.
var staticPaths = []string{
	"/", "/ashiqlar", "/ashiqlar/ustad-sagird", "/ashiq-aletleri", "/ashiq-geyimi", "/havalar", "/notlar",
	"/seirler", "/kitabxana", "/media", "/arxiv", "/goyce", "/goyce/rayonlar",
	"/goyce/xerite", "/goyce/fotolar", "/gorme-rejimi", "/tedris", "/xeberler",
}

// pagePaths maps editorial text pages to their portal URL; it mirrors
// frontend/src/features/about/pages.ts.
var pagePaths = map[string]string{
	"goyce-umumi-melumat":   "/goyce/umumi",
	"goyce-medeni-muhit":    "/goyce/muhit",
	"goyce-asiq-meclisleri": "/goyce/meclisler",
	"missiya":               "/haqqinda/missiya",
	"elmi-redaksiya":        "/haqqinda/redaksiya",
	"terefdaslar":           "/haqqinda/terefdaslar",
	"material-teqdim-etmek": "/haqqinda/teqdim",
	"elaqe":                 "/haqqinda/elaqe",
	"huquqi-melumatlar":     "/haqqinda/huquq",
}

// SitePage reports whether the menu of the site has a text page of this slug.
func SitePage(slug string) bool { return pagePaths[slug] != "" }

// collect appends one URL per published item of c.
func collect[T any](ctx context.Context, out *[]SitemapURL, c store.Collection[T], url func(T) (string, time.Time)) error {
	items, err := all(ctx, c, nil)
	if err != nil {
		return err
	}
	for _, it := range items {
		if path, mod := url(it); path != "" {
			*out = append(*out, SitemapURL{Path: path, LastMod: mod})
		}
	}
	return nil
}

// Sitemap lists every public page: sections, then each published record.
func (c *Catalog) Sitemap(ctx context.Context) ([]SitemapURL, error) {
	out := make([]SitemapURL, 0, 128)
	for _, p := range staticPaths {
		out = append(out, SitemapURL{Path: p})
	}
	steps := []func() error{
		func() error {
			return collect(ctx, &out, c.s.Ashiqs(), func(x domain.Ashiq) (string, time.Time) { return "/ashiq/" + x.Slug, x.UpdatedAt })
		},
		func() error {
			return collect(ctx, &out, c.s.Instruments(), func(x domain.Instrument) (string, time.Time) {
				return "/ashiq-aletleri/" + x.Slug, x.UpdatedAt
			})
		},
		func() error {
			return collect(ctx, &out, c.s.Havas(), func(x domain.Hava) (string, time.Time) { return "/hava/" + x.Slug, x.UpdatedAt })
		},
		func() error {
			return collect(ctx, &out, c.s.Poems(), func(x domain.Poem) (string, time.Time) { return "/seir/" + x.Slug, x.UpdatedAt })
		},
		func() error {
			return collect(ctx, &out, c.s.Publications(), func(x domain.Publication) (string, time.Time) {
				return "/kitabxana/" + x.Slug, x.UpdatedAt
			})
		},
		func() error {
			return collect(ctx, &out, c.s.Media(), func(x domain.MediaAsset) (string, time.Time) { return "/media/" + x.Slug, x.UpdatedAt })
		},
		func() error {
			return collect(ctx, &out, c.s.Archive(), func(x domain.ArchiveItem) (string, time.Time) {
				return "/arxiv/" + x.Slug, x.UpdatedAt
			})
		},
		func() error {
			return collect(ctx, &out, c.s.Places(), func(x domain.Place) (string, time.Time) { return "/yer/" + x.Slug, x.UpdatedAt })
		},
		func() error {
			return collect(ctx, &out, c.s.Lessons(), func(x domain.Lesson) (string, time.Time) { return "/tedris/" + x.Slug, x.UpdatedAt })
		},
		func() error {
			return collect(ctx, &out, c.s.News(), func(x domain.News) (string, time.Time) { return "/xeberler/" + x.Slug, x.UpdatedAt })
		},
		func() error {
			return collect(ctx, &out, c.s.Pages(), func(x domain.Page) (string, time.Time) { return pagePaths[x.Slug], x.UpdatedAt })
		},
	}
	for _, step := range steps {
		if err := step(); err != nil {
			return nil, mapErr(err)
		}
	}
	// The pages of the menu are there before their text is: forms, the people
	// of the portal, pictures of a section (QA #229).
	have := map[string]bool{}
	for _, u := range out {
		have[u.Path] = true
	}
	for _, p := range slices.Sorted(maps.Values(pagePaths)) {
		if !have[p] {
			out = append(out, SitemapURL{Path: p})
		}
	}
	return out, nil
}
