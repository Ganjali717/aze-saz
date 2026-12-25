package service

import (
	"context"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// Option is an enum value with its Azerbaijani label.
type Option struct {
	Value string `json:"value"`
	Label string `json:"label"`
}

// Meta is the reference data the client needs: enums with labels, the
// editable reference lists and values present in the data (periods, groups).
type Meta struct {
	SourceStatuses   []Option                                  `json:"sourceStatuses"`
	Rights           []Option                                  `json:"rights"`
	Workflows        []Option                                  `json:"workflows"`
	AshiqRoles       []Option                                  `json:"ashiqRoles"`
	HavaFeatures     []Option                                  `json:"havaFeatures"`
	MediaKinds       []Option                                  `json:"mediaKinds"`
	PlaceLevels      []Option                                  `json:"placeLevels"`
	SearchCategories []Option                                  `json:"searchCategories"`
	Alphabet         []string                                  `json:"alphabet"`
	Taxonomies       map[domain.TaxonomyKind][]domain.Taxonomy `json:"taxonomies"`
	Periods          []string                                  `json:"periods"`
	HavaGroups       []string                                  `json:"havaGroups"`
}

var (
	sourceStatusLabels = []Option{
		{"confirmed", "Təsdiqlənib"}, {"checking", "Mənbə yoxlanılır"},
		{"oral", "Şifahi məlumat"}, {"disputed", "Mübahisəli"},
	}
	rightsLabels = []Option{
		{"open", "Açıq giriş"}, {"portal_only", "Yalnız portal daxilində"}, {"abstract_open", "Xülasə açıq"},
		{"restricted", "Məhdud giriş"}, {"pending", "İcazə gözləyir"},
		{"unknown", "Hüquq sahibi məlum deyil"}, {"biblio_only", "Yalnız biblioqrafik qeyd"},
	}
	workflowLabels = []Option{
		{"draft", "Qaralama"}, {"in_edit", "Redaktədə"}, {"in_review", "Elmi yoxlamada"},
		{"approved", "Təsdiqlənib"}, {"published", "Dərc olunub"}, {"archived", "Arxivləşdirilib"},
	}
	roleLabels    = []Option{{"ustad", "Ustad"}, {"senetkar", "Sənətkar"}, {"ifaci", "İfaçı"}}
	featureLabels = []Option{{"audio", "Audio"}, {"video", "Video"}, {"notation", "Not"}, {"scholarly", "Elmi təsvir"}}
	kindLabels    = []Option{{"audio", "Audio"}, {"video", "Video"}, {"image", "Şəkil"}, {"document", "Sənəd"}}
	levelLabels   = []Option{{"mahal", "Mahal"}, {"rayon", "Rayon"}, {"kend", "Kənd"}}
)

// Meta returns the reference data.
func (c *Catalog) Meta(ctx context.Context) (Meta, error) {
	m := Meta{
		SourceStatuses: sourceStatusLabels, Rights: rightsLabels, Workflows: workflowLabels,
		AshiqRoles: roleLabels, HavaFeatures: featureLabels, MediaKinds: kindLabels, PlaceLevels: levelLabels,
		SearchCategories: searchCategoryOptions(), Alphabet: alphabet(),
		Taxonomies: map[domain.TaxonomyKind][]domain.Taxonomy{},
	}
	for _, k := range domain.TaxonomyKinds {
		terms, err := c.s.Taxonomies(ctx, k)
		if err != nil {
			return Meta{}, err
		}
		m.Taxonomies[k] = terms
	}
	var err error
	if m.Periods, err = facetValues(ctx, c.s.Ashiqs(), store.FieldPeriod); err != nil {
		return Meta{}, err
	}
	if m.HavaGroups, err = facetValues(ctx, c.s.Havas(), store.FieldGroup); err != nil {
		return Meta{}, err
	}
	return m, nil
}

// facetValues lists the distinct values of a field among public items, in
// the order the store returns them.
func facetValues[T any](ctx context.Context, c store.Collection[T], field string) ([]string, error) {
	p, err := c.List(ctx, store.Query{Limit: 1, Facets: []string{field}, Visibility: pub})
	if err != nil {
		return nil, err
	}
	out := []string{}
	for _, v := range p.Facets[field] {
		out = append(out, v.Value)
	}
	return out, nil
}

// TaxonomyLabels maps the slugs of one reference list to their Azerbaijani
// labels.
func (c *Catalog) TaxonomyLabels(ctx context.Context, kind domain.TaxonomyKind) (map[string]string, error) {
	terms, err := c.s.Taxonomies(ctx, kind)
	out := make(map[string]string, len(terms))
	for _, t := range terms {
		out[t.Slug] = t.Label.AZ
	}
	return out, err
}

// EnumLabels are the words for the roles of an ashiq and the levels of a place.
func EnumLabels() (roles, levels map[string]string) {
	of := func(xs []Option) map[string]string {
		m := make(map[string]string, len(xs))
		for _, x := range xs {
			m[x.Value] = x.Label
		}
		return m
	}
	return of(roleLabels), of(levelLabels)
}
