package main

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
	"github.com/Ganjali717/aze-saz/backend/internal/web"
)

// heroLead is the line under the heading of the home page, with how much
// there is, in the words of features/home/Hero.tsx. "" when it is not known:
// the page then writes it itself.
func heroLead(ctx context.Context, c *service.Catalog, titles map[string]string) string {
	n, err := c.Counts(ctx)
	if err != nil || titles["hero.lead"] == "" {
		return ""
	}
	var counted []string
	for _, k := range []string{"ashiqs", "havas", "poems"} {
		if n[k] > 0 {
			counted = append(counted, fmt.Sprintf("%d %s", n[k], titles["hero."+k]))
		}
	}
	lead := titles["hero.lead"]
	if len(counted) > 0 {
		lead += ": " + strings.Join(counted, ", ")
	}
	return lead + ". " + titles["hero.ask"]
}

// openWeb serves the built SPA from WEB_DIR with per-route heads (M4). The
// section titles come from dist/head.json (written from az.ts by Vite).
func openWeb(dir, baseURL string, c *service.Catalog, seo func(context.Context, domain.Kind, string) (cms.SEO, bool), own func(ctx context.Context, slug string) (title, description string, err error)) (*web.Site, error) {
	words := map[string]map[string]string{}
	for _, l := range web.Languages() {
		name := "head." + l + ".json"
		if l == "az" {
			name = "head.json"
		}
		titles := map[string]string{}
		if raw, err := os.ReadFile(filepath.Join(dir, name)); err == nil { // #nosec G304 -- operator-configured WEB_DIR
			if err := json.Unmarshal(raw, &titles); err != nil {
				return nil, fmt.Errorf("web: %s: %w", name, err)
			}
		}
		words[l] = titles
	}
	// The words of the page's language.
	tr := func(ctx context.Context, key string) string {
		return cmp.Or(words[service.LangOf(ctx)][key], words["az"][key])
	}
	desc := func(ctx context.Context) string { return tr(ctx, "description") }
	static := func(key string) web.Resolver {
		return func(ctx context.Context, _ map[string]string) (web.Head, bool) {
			title, lead := tr(ctx, key), tr(ctx, key+".lead")
			return web.Head{Title: title, Description: cmp.Or(lead, desc(ctx)), First: &web.First{Page: key, Heading: title, Lead: lead}}, true
		}
	}
	// A part of a section has its own words, «goyce/muhit»; one without
	// them is not a page.
	part := func(section, param string) web.Resolver {
		return func(ctx context.Context, p map[string]string) (web.Head, bool) {
			key := section + "/" + p[param]
			title, lead := tr(ctx, key), tr(ctx, key+".lead")
			return web.Head{Title: title, Description: cmp.Or(lead, desc(ctx)), First: &web.First{Page: section, Heading: title, Lead: lead}}, title != ""
		}
	}
	detail := func(get func(ctx context.Context, slug string) (title, description string, picture *domain.Picture, err error)) web.Resolver {
		return func(ctx context.Context, p map[string]string) (web.Head, bool) {
			title, d, pic, err := get(ctx, p["slug"])
			if err != nil {
				return web.Head{}, false
			}
			if d == "" {
				d = desc(ctx)
			}
			return web.Head{Title: title, Description: d, Image: shareable(baseURL, pic), First: &web.First{Heading: title}}, true
		}
	}
	join := func(parts ...string) string {
		var out []string
		for _, s := range parts {
			if s = strings.TrimSpace(s); s != "" {
				out = append(out, s)
			}
		}
		return strings.Join(out, " · ")
	}
	str := func(s *string) string {
		if s == nil {
			return ""
		}
		return *s
	}
	// The words of the reference lists, not their codes («tecnis»; QA #229).
	// The server has them, the roles and the levels in Azerbaijani only: a
	// description in another language does without.
	term := func(ctx context.Context, kind domain.TaxonomyKind, slug string) string {
		if service.LangOf(ctx) != "az" {
			return ""
		}
		labels, err := c.TaxonomyLabels(ctx, kind)
		if err != nil {
			return ""
		}
		return labels[slug]
	}
	roles, levels := service.EnumLabels()
	azOnly := func(ctx context.Context, word string) string {
		if service.LangOf(ctx) != "az" {
			return ""
		}
		return word
	}
	first := func(xs []service.PlaceRef) string {
		if len(xs) == 0 {
			return ""
		}
		return xs[0].Name
	}
	page := func(name string) string { return "src/pages/" + name + ".tsx" }
	routes := []web.Route{
		// The emphasis of the hero heading is in italics.
		{Pattern: "/", Module: page("HomePage"), Head: func(ctx context.Context, _ map[string]string) (web.Head, bool) {
			return web.Head{Description: cmp.Or(tr(ctx, "home.lead"), desc(ctx)), First: &web.First{Page: "home", Hero: true, Heading: tr(ctx, "home"), Lead: heroLead(ctx, c, words[service.LangOf(ctx)])}}, true
		}, Fonts: []string{
			"cormorant-garamond-latin-500-italic", "cormorant-garamond-az-500-italic",
		}},
		{Pattern: "/ashiqlar", Module: page("AshiqsPage"), Head: static("ashiqs")},
		{Pattern: "/ashiqlar/ustad-sagird", Module: page("LineagePage"), Head: static("lineage")},
		{Pattern: "/ashiq/{slug}", Module: page("AshiqPage"), Head: detail(func(ctx context.Context, s string) (string, string, *domain.Picture, error) {
			a, err := c.Ashiq(ctx, s)
			return a.DisplayName, join(a.DisplayName, azOnly(ctx, roles[string(a.Role)]), a.Period, first(a.Places)), a.Picture, err
		})},
		{Pattern: "/ashiq-aletleri", Module: page("InstrumentsPage"), Head: static("instruments")},
		{Pattern: "/ashiq-geyimi", Module: page("DressPage"), Head: static("dress")},
		{Pattern: "/ashiq-aletleri/{slug}", Module: page("InstrumentPage"), Head: detail(func(ctx context.Context, s string) (string, string, *domain.Picture, error) {
			i, err := c.Instrument(ctx, s)
			return i.Name, cmp.Or(str(i.Summary), join(i.Name, tr(ctx, "instruments"), str(i.Tradition))), i.Picture, err
		})},
		{Pattern: "/havalar", Module: page("HavasPage"), Head: static("havas")},
		{Pattern: "/hava/{slug}", Module: page("HavaPage"), Head: detail(func(ctx context.Context, s string) (string, string, *domain.Picture, error) {
			h, err := c.Hava(ctx, s)
			return h.Name, join(h.Name, tr(ctx, "havas"), h.Group), h.Picture, err
		})},
		{Pattern: "/notlar", Module: page("NotationsPage"), Head: static("notations")},
		{Pattern: "/seirler", Module: page("PoemsPage"), Head: static("poems")},
		{Pattern: "/seir/{slug}", Module: page("PoemPage"), Head: detail(func(ctx context.Context, s string) (string, string, *domain.Picture, error) {
			p, err := c.Poem(ctx, s)
			author := ""
			if p.Author != nil {
				author = p.Author.DisplayName
			}
			return p.Title, join(p.Title, author, term(ctx, domain.TaxPoemGenre, p.Genre)), p.Picture, err
		})},
		{Pattern: "/kitabxana", Module: page("LibraryPage"), Head: static("library")},
		{Pattern: "/kitabxana/{slug}", Module: page("PublicationPage"), Head: detail(func(ctx context.Context, s string) (string, string, *domain.Picture, error) {
			p, err := c.Publication(ctx, s)
			year := ""
			if p.Year != nil {
				year = strconv.Itoa(*p.Year)
			}
			return p.Title, cmp.Or(str(p.Abstract), join(p.Title, strings.Join(p.Authors, ", "), year, term(ctx, domain.TaxPubType, p.Type))), p.Picture, err
		})},
		{Pattern: "/kitabxana/{slug}/oxu", Module: page("ReaderPage"), Head: func(ctx context.Context, p map[string]string) (web.Head, bool) {
			// The same words as the record itself: the search engines have that.
			x, err := c.Publication(ctx, p["slug"])
			return web.Head{Title: x.Title, Description: desc(ctx), NoIndex: true}, err == nil
		}},
		{Pattern: "/media", Module: page("MediaListPage"), Head: static("media")},
		{Pattern: "/media/{slug}", Module: page("MediaPage"), Head: detail(func(ctx context.Context, s string) (string, string, *domain.Picture, error) {
			m, err := c.MediaItem(ctx, s)
			return m.Title, join(m.Title, term(ctx, domain.TaxMediaType, m.Type), tr(ctx, "media")), m.Picture, err
		})},
		{Pattern: "/arxiv", Module: page("ArchivePage"), Head: static("archive")},
		{Pattern: "/arxiv/{slug}", Module: page("ArchiveItemPage"), Head: detail(func(ctx context.Context, s string) (string, string, *domain.Picture, error) {
			a, err := c.ArchiveItem(ctx, s)
			return a.Title, cmp.Or(str(a.Description), join(a.Title, tr(ctx, "archive"))), a.Picture, err
		})},
		{Pattern: "/gorme-rejimi", Module: page("VisionPage"), Head: static("vision")},
		{Pattern: "/goyce", Module: page("GoycePage"), Head: static("goyce")},
		{Pattern: "/goyce/{section}", Module: page("GoycePage"), Head: part("goyce", "section")},
		{Pattern: "/yer/{slug}", Module: page("PlacePage"), Head: detail(func(ctx context.Context, s string) (string, string, *domain.Picture, error) {
			p, err := c.Place(ctx, s)
			names := []string{p.Name, azOnly(ctx, levels[string(p.Level)])}
			for _, x := range p.Chain {
				if x.Name != p.Name {
					names = append(names, x.Name)
				}
			}
			return p.Name, join(names...), p.Picture, err
		})},
		{Pattern: "/tedris", Module: page("LessonsPage"), Head: static("lessons")},
		{Pattern: "/tedris/{slug}", Module: page("LessonPage"), Head: detail(func(ctx context.Context, s string) (string, string, *domain.Picture, error) {
			l, err := c.Lesson(ctx, s)
			return l.Title, join(l.Title, tr(ctx, "lessons")), l.Picture, err
		})},
		{Pattern: "/xeberler", Module: page("NewsListPage"), Head: static("news")},
		{Pattern: "/xeberler/{slug}", Module: page("NewsItemPage"), Head: detail(func(ctx context.Context, s string) (string, string, *domain.Picture, error) {
			n, err := c.NewsItem(ctx, s)
			return n.Title, n.Lead, n.Picture, err
		})},
		{Pattern: "/haqqinda/{page}", Module: page("AboutPage"), Head: part("about", "page")},
		{Pattern: "/sehife/{slug}", Module: page("BuilderPage"), Head: func(ctx context.Context, p map[string]string) (web.Head, bool) {
			h, ok := detail(func(ctx context.Context, s string) (string, string, *domain.Picture, error) {
				title, d, err := own(ctx, s)
				return title, d, nil, err
			})(ctx, p)
			h.First = nil // it opens with the owner's own block
			return h, ok
		}},
		{Pattern: "/axtaris", Module: page("SearchPage"), Head: func(ctx context.Context, _ map[string]string) (web.Head, bool) {
			return web.Head{Title: tr(ctx, "search"), NoIndex: true}, true
		}},
		{Pattern: "/cms", Module: "src/features/cms/CmsApp.tsx", Head: noindex(words["az"]["cms"])},
		{Pattern: "/cms/{rest}", Module: "src/features/cms/CmsApp.tsx", Head: noindex(words["az"]["cms"])},
		{Pattern: "/cms/{a}/{b}", Module: "src/features/cms/CmsApp.tsx", Head: noindex(words["az"]["cms"])},
		{Pattern: "/cms/{a}/{b}/{c}", Module: "src/features/cms/CmsApp.tsx", Head: noindex(words["az"]["cms"])},
	}
	// Editors' SEO overrides (CMS) win over the generated head of a detail
	// page: title, description, Open Graph image, noindex.
	for i, r := range routes {
		// Every page opens with a heading in this face, Latin letters and the
		// Azerbaijani ə, ğ… apart: it is what the visitor waits for.
		routes[i].Fonts = append([]string{"cormorant-garamond-latin-500-normal", "cormorant-garamond-az-500-normal"}, r.Fonts...)
		kind, ok := detailKind(r.Pattern)
		if !ok {
			continue
		}
		gen := r.Head
		routes[i].Head = func(ctx context.Context, p map[string]string) (web.Head, bool) {
			h, ok := gen(ctx, p)
			if !ok {
				return h, false
			}
			v, found := seo(ctx, kind, p["slug"])
			if !found {
				return h, true
			}
			// The words of the editors are Azerbaijani; the rest holds for all.
			own := web.LangOf(ctx) == "az"
			if own && v.Title != nil {
				h.Title = *v.Title
			}
			if own && v.Description != nil {
				h.Description = *v.Description
			}
			if v.OGImage != nil {
				h.Image = absolute(baseURL, *v.OGImage)
			}
			h.NoIndex = h.NoIndex || v.NoIndex
			return h, true
		}
	}
	for i, r := range routes {
		if head := r.Head; head != nil {
			routes[i].Head = func(ctx context.Context, p map[string]string) (web.Head, bool) {
				return head(service.WithLang(ctx, web.LangOf(ctx)), p)
			}
		}
	}
	return web.New(dir, baseURL, routes)
}

// detailKind finds the kind of a detail route ("/ashiq/{slug}" → ashiq).
func detailKind(pattern string) (domain.Kind, bool) {
	for _, k := range []domain.Kind{domain.KindAshiq, domain.KindInstrument, domain.KindHava, domain.KindPoem,
		domain.KindPublication, domain.KindMedia, domain.KindArchive, domain.KindPlace, domain.KindLesson, domain.KindNews} {
		if p, _ := domain.PublicPath(k, "{slug}"); p == pattern {
			return k, true
		}
	}
	return "", false
}

// shareable is the picture of an item for a link in a messenger: the widest
// file up to 1600 px in a format they all read. "" = the picture of the site.
func shareable(base string, p *domain.Picture) string {
	if p == nil {
		return ""
	}
	best := domain.ImageSrc{}
	for _, x := range p.Srcs {
		if x.Mime != "image/avif" && x.Width <= 1600 && x.Width > best.Width {
			best = x
		}
	}
	return absolute(base, best.URL)
}

func absolute(base, p string) string {
	if strings.HasPrefix(p, "/") {
		return strings.TrimRight(base, "/") + p
	}
	return p
}

func noindex(title string) web.Resolver {
	return func(context.Context, map[string]string) (web.Head, bool) {
		return web.Head{Title: title, NoIndex: true}, true
	}
}
