// Package memory is the in-memory store adapter. It serves the seed in
// development and staging and is the reference implementation for the store
// contract tests.
package memory

import (
	"context"
	"slices"
	"strings"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// Store is an immutable in-memory store built from a Dataset.
type Store struct {
	ashiqs       *collection[domain.Ashiq]
	havas        *collection[domain.Hava]
	poems        *collection[domain.Poem]
	publications *collection[domain.Publication]
	media        *collection[domain.MediaAsset]
	notations    *collection[domain.Notation]
	places       *collection[domain.Place]
	archive      *collection[domain.ArchiveItem]
	lessons      *collection[domain.Lesson]
	news         *collection[domain.News]
	pages        *collection[domain.Page]
	sources      *collection[domain.Source]
	glossary     *collection[domain.GlossaryTerm]
	instruments  *collection[domain.Instrument]

	relations  []domain.Relation
	taxonomies []domain.Taxonomy
	featured   domain.Featured
}

var _ store.Store = (*Store)(nil)

// New builds a store from d. It expects d to be consistent (seed.Validate);
// dangling references simply produce no matches.
func New(d store.Dataset) *Store {
	ix := newIndex(d)
	f := store.CollectionFields
	return &Store{
		ashiqs: newCollection(f["ashiq"], d.Ashiqs, func(a domain.Ashiq) entry[domain.Ashiq] {
			return entry[domain.Ashiq]{
				id: a.ID, slug: a.Slug, key: a.SortKey, ed: a.Editorial,
				text: fold(append([]string{a.DisplayName, a.Name}, a.AltNames...)...),
				fields: map[string][]string{
					store.FieldRole:   {string(a.Role)},
					store.FieldPeriod: {a.Period},
					store.FieldPlace:  ix.placeChainSlugs(a.PlaceID),
					store.FieldGenre:  a.Genres,
					store.FieldLetter: {a.Letter},
				},
			}
		}),
		havas: newCollection(f["hava"], d.Havas, func(h domain.Hava) entry[domain.Hava] {
			features := make([]string, len(h.Features))
			for i, x := range h.Features {
				features[i] = string(x)
			}
			return entry[domain.Hava]{
				id: h.ID, slug: h.Slug, key: h.SortKey, ed: h.Editorial,
				text: fold(append([]string{h.Name}, h.AltNames...)...),
				fields: map[string][]string{
					store.FieldGroup:     {h.Group},
					store.FieldFeature:   features,
					store.FieldPerformer: ix.slugs(domain.KindAshiq, ix.from(domain.KindHava, h.ID, domain.AshiqHavaTypes...)),
				},
			}
		}),
		poems: newCollection(f["poem"], d.Poems, func(p domain.Poem) entry[domain.Poem] {
			return entry[domain.Poem]{
				id: p.ID, slug: p.Slug, key: p.SortKey, ed: p.Editorial,
				text: fold(p.Title, deref(p.Topic)),
				fields: map[string][]string{
					store.FieldGenre:  {p.Genre},
					store.FieldTopic:  optional(p.Topic),
					store.FieldAuthor: ix.slugs(domain.KindAshiq, ix.from(domain.KindPoem, p.ID, domain.RelAuthorOf)),
					store.FieldHava:   ix.slugs(domain.KindHava, ix.to(domain.KindPoem, p.ID, domain.RelSungTo)),
				},
			}
		}),
		publications: newCollection(f["publication"], d.Publications, func(p domain.Publication) entry[domain.Publication] {
			return entry[domain.Publication]{
				id: p.ID, slug: p.Slug, key: p.SortKey, ed: p.Editorial,
				text: fold(append([]string{p.Title, deref(p.Field)}, p.Authors...)...),
				fields: map[string][]string{
					store.FieldType:   {p.Type},
					store.FieldField:  optional(p.Field),
					store.FieldRights: {string(p.Rights)},
				},
			}
		}),
		media: newCollection(f["media"], d.Media, func(m domain.MediaAsset) entry[domain.MediaAsset] {
			return entry[domain.MediaAsset]{
				id: m.ID, slug: m.Slug, key: m.SortKey, ed: m.Editorial,
				text: fold(m.Title),
				fields: map[string][]string{
					store.FieldType:  {m.Type},
					store.FieldKind:  {string(m.Kind)},
					store.FieldAshiq: ix.slugs(domain.KindAshiq, ix.from(domain.KindMedia, m.ID, domain.RelParticipant)),
				},
			}
		}),
		notations: newCollection(f["notation"], d.Notations, func(n domain.Notation) entry[domain.Notation] {
			return entry[domain.Notation]{
				id: n.ID, slug: n.Slug, key: n.SortKey, ed: n.Editorial,
				text:   fold(n.Title),
				fields: map[string][]string{store.FieldHava: ix.slugs(domain.KindHava, []string{n.HavaID})},
			}
		}),
		places: newCollection(f["place"], d.Places, func(p domain.Place) entry[domain.Place] {
			var parent []string
			if p.ParentID != nil {
				parent = ix.slugs(domain.KindPlace, []string{*p.ParentID})
			}
			return entry[domain.Place]{
				id: p.ID, slug: p.Slug, key: search.SortKey(p.Name), ed: p.Editorial,
				text:   fold(p.Name, deref(p.HistName), deref(p.ModernName)),
				fields: map[string][]string{store.FieldLevel: {string(p.Level)}, store.FieldParent: parent},
			}
		}),
		archive: newCollection(f["archive"], d.Archive, func(a domain.ArchiveItem) entry[domain.ArchiveItem] {
			return entry[domain.ArchiveItem]{
				id: a.ID, slug: a.Slug, key: a.SortKey, ed: a.Editorial,
				text:   fold(a.Title, deref(a.Description)),
				fields: map[string][]string{store.FieldType: {a.Type}},
			}
		}),
		lessons: newCollection(f["lesson"], d.Lessons, func(l domain.Lesson) entry[domain.Lesson] {
			return entry[domain.Lesson]{
				id: l.ID, slug: l.Slug, key: l.SortKey, ed: l.Editorial,
				text:   fold(l.Title),
				fields: map[string][]string{store.FieldCategory: {l.Category}},
			}
		}),
		news: newCollection(f["news"], d.News, func(n domain.News) entry[domain.News] {
			return entry[domain.News]{
				id: n.ID, slug: n.Slug, key: n.SortKey, ed: n.Editorial,
				text:   fold(n.Title, n.Lead),
				fields: map[string][]string{store.FieldCategory: {n.Category}},
			}
		}),
		pages: newCollection(f["page"], d.Pages, func(p domain.Page) entry[domain.Page] {
			return entry[domain.Page]{
				id: p.ID, slug: p.Slug, key: p.SortKey, ed: p.Editorial,
				text:   fold(p.Title, deref(p.Lead)),
				fields: map[string][]string{store.FieldSection: {string(p.Section)}},
			}
		}),
		sources: newCollection(f["source"], d.Sources, func(s domain.Source) entry[domain.Source] {
			return entry[domain.Source]{id: s.ID, slug: s.ID, key: s.SortKey, ed: s.Editorial, text: fold(s.Title)}
		}),
		glossary: newCollection(f["glossary"], d.Glossary, func(g domain.GlossaryTerm) entry[domain.GlossaryTerm] {
			return entry[domain.GlossaryTerm]{
				id: g.ID, slug: g.Slug, key: g.SortKey, ed: g.Editorial,
				text:   fold(g.Term, deref(g.Definition)),
				fields: map[string][]string{store.FieldLetter: {search.Letter(g.Term)}},
			}
		}),
		instruments: newCollection(f["instrument"], d.Instruments, func(i domain.Instrument) entry[domain.Instrument] {
			return entry[domain.Instrument]{
				id: i.ID, slug: i.Slug, key: i.SortKey, ed: i.Editorial,
				text: fold(append([]string{i.Name}, i.AltNames...)...),
			}
		}),
		relations:  slices.Clone(d.Relations),
		taxonomies: slices.Clone(d.Taxonomies),
		featured:   d.Featured,
	}
}

func (s *Store) Ashiqs() store.Collection[domain.Ashiq]             { return s.ashiqs }
func (s *Store) Havas() store.Collection[domain.Hava]               { return s.havas }
func (s *Store) Poems() store.Collection[domain.Poem]               { return s.poems }
func (s *Store) Publications() store.Collection[domain.Publication] { return s.publications }
func (s *Store) Media() store.Collection[domain.MediaAsset]         { return s.media }
func (s *Store) Notations() store.Collection[domain.Notation]       { return s.notations }
func (s *Store) Places() store.Collection[domain.Place]             { return s.places }
func (s *Store) Archive() store.Collection[domain.ArchiveItem]      { return s.archive }
func (s *Store) Lessons() store.Collection[domain.Lesson]           { return s.lessons }
func (s *Store) News() store.Collection[domain.News]                { return s.news }
func (s *Store) Pages() store.Collection[domain.Page]               { return s.pages }
func (s *Store) Sources() store.Collection[domain.Source]           { return s.sources }
func (s *Store) Glossary() store.Collection[domain.GlossaryTerm]    { return s.glossary }
func (s *Store) Instruments() store.Collection[domain.Instrument]   { return s.instruments }

// Relations returns matching relations in their stored order.
func (s *Store) Relations(_ context.Context, q store.RelationQuery) ([]domain.Relation, error) {
	out := []domain.Relation{}
	for _, r := range s.relations {
		if q.From != nil && r.From != *q.From {
			continue
		}
		if q.To != nil && r.To != *q.To {
			continue
		}
		if len(q.Types) > 0 && !slices.Contains(q.Types, r.Type) {
			continue
		}
		out = append(out, r)
	}
	return out, nil
}

// Taxonomies returns the terms of one list ordered by Order, "Digər" last.
func (s *Store) Taxonomies(_ context.Context, kind domain.TaxonomyKind) ([]domain.Taxonomy, error) {
	out := []domain.Taxonomy{}
	for _, t := range s.taxonomies {
		if t.Kind == kind {
			out = append(out, t)
		}
	}
	slices.SortStableFunc(out, func(a, b domain.Taxonomy) int {
		if a.IsOther != b.IsOther {
			if a.IsOther {
				return 1
			}
			return -1
		}
		return a.Order - b.Order
	})
	return out, nil
}

// Featured returns the editors' home page selection.
func (s *Store) Featured(context.Context) (domain.Featured, error) { return s.featured, nil }

// Ping always succeeds: the data lives in process memory.
func (s *Store) Ping(context.Context) error { return nil }

func fold(parts ...string) string {
	return search.Fold(strings.Join(parts, " "))
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func optional(s *string) []string {
	if s == nil {
		return nil
	}
	return []string{*s}
}
