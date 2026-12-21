package service

import (
	"cmp"
	"context"
	"slices"
	"strings"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// SearchCategory is a group of the global search (TZ v2 §2, §4.6).
type SearchCategory string

const (
	CatAshiq  SearchCategory = "ashiq"
	CatHava   SearchCategory = "hava"
	CatSheir  SearchCategory = "sheir"
	CatKitab  SearchCategory = "kitab"
	CatMeqale SearchCategory = "meqale"
	CatMuhit  SearchCategory = "muhit"
	CatYer    SearchCategory = "yer"
	CatMedia  SearchCategory = "media" // only in "Hamısı" (all)
	CatDers   SearchCategory = "ders"  // only in "Hamısı" (all)
)

// searchCategories are the selectable categories plus the all-only ones, in
// display order.
type categoryDef struct {
	cat     SearchCategory
	label   string
	allOnly bool
}

var searchCategories = []categoryDef{
	{CatAshiq, "Aşıq", false}, {CatHava, "Hava", false}, {CatSheir, "Şeir", false},
	{CatKitab, "Kitab", false}, {CatMeqale, "Məqalə", false}, {CatMuhit, "Mühit", false},
	{CatYer, "Yer adı", false}, {CatMedia, "Media", true}, {CatDers, "Dərs", true},
}

// Publication types per category. Confirmed by the customer (DECISIONS §4);
// "Digər" belongs to neither and is found only through "Hamısı" of the library.
var (
	kitabTypes  = []string{"kitab", "monoqrafiya", "dissertasiya", "arxiv-menbesi", "biblioqrafik-qeyd"}
	meqaleTypes = []string{"meqale", "konfrans-materiali"}
)

func searchCategoryOptions() []Option {
	out := make([]Option, 0, len(searchCategories))
	for _, c := range searchCategories {
		out = append(out, Option{Value: string(c.cat), Label: c.label})
	}
	return out
}

// ValidSearchCategory reports whether c can be requested with type=. The
// all-only categories (media, dərs) appear only in "Hamısı".
func ValidSearchCategory(c string) bool {
	return slices.ContainsFunc(searchCategories, func(x categoryDef) bool { return string(x.cat) == c && !x.allOnly })
}

// SearchHit is one result.
type SearchHit struct {
	Kind     domain.Kind `json:"kind"`
	Slug     string      `json:"slug"`
	Title    string      `json:"title"`
	Subtitle *string     `json:"subtitle"`
	IsSample bool        `json:"isSample"`
}

// SearchGroup is the hits of one category.
type SearchGroup struct {
	Category SearchCategory `json:"category"`
	Total    int            `json:"total"`
	Items    []SearchHit    `json:"items"`
}

// SearchResult groups hits by category.
type SearchResult struct {
	Query  string        `json:"query"`
	Type   *string       `json:"type"`
	Total  int           `json:"total"`
	Groups []SearchGroup `json:"groups"`
}

// MinSearchLength is the shortest folded query that is searched.
const MinSearchLength = 2

// Search runs q over one category, or over all of them when cat is "".
// Within a group, exact title matches come first, then prefix matches, then
// the rest in list order.
func (c *Catalog) Search(ctx context.Context, q string, cat string, limit int) (SearchResult, error) {
	folded := search.Fold(q)
	if len([]rune(folded)) < MinSearchLength {
		return SearchResult{}, ErrBadQuery
	}
	res := SearchResult{Query: q, Groups: []SearchGroup{}}
	if cat != "" {
		res.Type = &cat
	}
	for _, sc := range searchCategories {
		if cat != "" && string(sc.cat) != cat {
			continue
		}
		hits, err := c.searchCategory(ctx, sc.cat, folded)
		if err != nil {
			return SearchResult{}, err
		}
		rank(hits, folded)
		g := SearchGroup{Category: sc.cat, Total: len(hits), Items: hits}
		if len(g.Items) > limit {
			g.Items = g.Items[:limit]
		}
		res.Total += g.Total
		res.Groups = append(res.Groups, g)
	}
	return res, nil
}

func (c *Catalog) searchCategory(ctx context.Context, cat SearchCategory, folded string) ([]SearchHit, error) {
	q := store.Query{Text: folded, Visibility: pub}
	switch cat {
	case CatAshiq:
		return hits(ctx, c.s.Ashiqs(), q, func(a domain.Ashiq) SearchHit {
			return SearchHit{Kind: domain.KindAshiq, Slug: a.Slug, Title: a.DisplayName, Subtitle: &a.Period, IsSample: a.IsSample}
		})
	case CatHava:
		return hits(ctx, c.s.Havas(), q, func(h domain.Hava) SearchHit {
			return SearchHit{Kind: domain.KindHava, Slug: h.Slug, Title: h.Name, Subtitle: &h.Group, IsSample: h.IsSample}
		})
	case CatSheir:
		return hits(ctx, c.s.Poems(), q, func(p domain.Poem) SearchHit {
			return SearchHit{Kind: domain.KindPoem, Slug: p.Slug, Title: p.Title, Subtitle: p.Topic, IsSample: p.IsSample}
		})
	case CatKitab, CatMeqale:
		types := kitabTypes
		if cat == CatMeqale {
			types = meqaleTypes
		}
		all, err := hits(ctx, c.s.Publications(), q, func(p domain.Publication) SearchHit {
			sub := p.Type
			return SearchHit{Kind: domain.KindPublication, Slug: p.Slug, Title: p.Title, Subtitle: &sub, IsSample: p.IsSample}
		})
		return slices.DeleteFunc(all, func(h SearchHit) bool { return !slices.Contains(types, *h.Subtitle) }), err
	case CatMuhit:
		q.Filters = map[string]string{store.FieldSection: string(domain.SectionGoyce)}
		return hits(ctx, c.s.Pages(), q, func(p domain.Page) SearchHit {
			return SearchHit{Kind: domain.KindPage, Slug: p.Slug, Title: p.Title, Subtitle: p.Lead, IsSample: p.IsSample}
		})
	case CatYer:
		return hits(ctx, c.s.Places(), q, func(p domain.Place) SearchHit {
			lvl := string(p.Level)
			return SearchHit{Kind: domain.KindPlace, Slug: p.Slug, Title: p.Name, Subtitle: &lvl, IsSample: p.IsSample}
		})
	case CatMedia:
		return hits(ctx, c.s.Media(), q, func(m domain.MediaAsset) SearchHit {
			return SearchHit{Kind: domain.KindMedia, Slug: m.Slug, Title: m.Title, Subtitle: &m.Type, IsSample: m.IsSample}
		})
	case CatDers:
		return hits(ctx, c.s.Lessons(), q, func(l domain.Lesson) SearchHit {
			return SearchHit{Kind: domain.KindLesson, Slug: l.Slug, Title: l.Title, Subtitle: &l.Category, IsSample: l.IsSample}
		})
	}
	return nil, ErrBadQuery
}

func hits[T any](ctx context.Context, c store.Collection[T], q store.Query, conv func(T) SearchHit) ([]SearchHit, error) {
	p, err := c.List(ctx, q)
	if err != nil {
		return nil, err
	}
	out := make([]SearchHit, len(p.Items))
	for i, it := range p.Items {
		out[i] = conv(it)
	}
	return out, nil
}

// rank orders hits: exact folded title match, then title prefix, then a
// title word starting with the query, then the rest (matches in other
// fields); stable, so list order breaks ties.
func rank(hits []SearchHit, folded string) {
	score := func(h SearchHit) int {
		t := search.Fold(h.Title)
		switch {
		case t == folded:
			return 0
		case strings.HasPrefix(t, folded):
			return 1
		case strings.Contains(" "+t, " "+folded):
			return 2
		}
		return 3
	}
	slices.SortStableFunc(hits, func(a, b SearchHit) int { return cmp.Compare(score(a), score(b)) })
}

func alphabet() []string { return slices.Clone(search.Alphabet) }
