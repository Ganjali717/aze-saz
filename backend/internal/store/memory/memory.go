// Package memory is the in-memory store adapter. It serves the seed in
// development and staging and is the reference implementation for the store
// contract tests.
package memory

import (
	"context"
	"slices"
	"strings"
	"sync"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/derive"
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
	images       *collection[domain.Image]

	relations  []domain.Relation
	taxonomies []domain.Taxonomy
	featured   domain.Featured

	weeksMu sync.Mutex
	weeks   []domain.AshiqWeek
}

var _ store.Store = (*Store)(nil)

// New builds a store from d. It expects d to be consistent (seed.Validate);
// dangling references simply produce no matches.
func New(d store.Dataset) *Store {
	ix := derive.NewIndex(d)
	f := store.CollectionFields
	return &Store{
		ashiqs:       newCollection(f["ashiq"], d.Ashiqs, ix.Ashiq),
		havas:        newCollection(f["hava"], d.Havas, ix.Hava),
		poems:        newCollection(f["poem"], d.Poems, ix.Poem),
		publications: newCollection(f["publication"], d.Publications, ix.Publication),
		media:        newCollection(f["media"], d.Media, ix.Media),
		notations:    newCollection(f["notation"], d.Notations, ix.Notation),
		places:       newCollection(f["place"], d.Places, ix.Place),
		archive:      newCollection(f["archive"], d.Archive, ix.Archive),
		lessons:      newCollection(f["lesson"], d.Lessons, ix.Lesson),
		news:         newCollection(f["news"], d.News, ix.News),
		pages:        newCollection(f["page"], d.Pages, ix.Page),
		sources:      newCollection(f["source"], d.Sources, ix.Source),
		glossary:     newCollection(f["glossary"], d.Glossary, ix.Glossary),
		instruments:  newCollection(f["instrument"], d.Instruments, ix.Instrument),
		images:       newCollection(f["image"], d.Images, ix.Image),
		relations:    slices.Clone(d.Relations),
		taxonomies:   slices.Clone(d.Taxonomies),
		featured:     d.Featured,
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
func (s *Store) Images() store.Collection[domain.Image]             { return s.images }

// Relations returns matching relations in their stored order.
func (s *Store) Relations(_ context.Context, q store.RelationQuery) ([]domain.Relation, error) {
	out := []domain.Relation{}
	from, to := q.Ends()
	for _, r := range s.relations {
		if !from.Admits(r.From) || !to.Admits(r.To) {
			continue
		}
		if len(q.Types) > 0 && !slices.Contains(q.Types, r.Type) {
			continue
		}
		out = append(out, r)
	}
	return out, nil
}

// Totals counts the visible items of each kind.
func (s *Store) Totals(_ context.Context, kinds []domain.Kind, v store.Visibility) (map[domain.Kind]int, error) {
	count := map[domain.Kind]func(store.Visibility) int{
		domain.KindAshiq:       s.ashiqs.total,
		domain.KindHava:        s.havas.total,
		domain.KindPoem:        s.poems.total,
		domain.KindPublication: s.publications.total,
		domain.KindMedia:       s.media.total,
		domain.KindNotation:    s.notations.total,
		domain.KindPlace:       s.places.total,
		domain.KindArchive:     s.archive.total,
		domain.KindLesson:      s.lessons.total,
		domain.KindNews:        s.news.total,
		domain.KindPage:        s.pages.total,
		domain.KindSource:      s.sources.total,
		domain.KindGlossary:    s.glossary.total,
		domain.KindInstrument:  s.instruments.total,
		domain.KindImage:       s.images.total,
	}
	out := make(map[domain.Kind]int, len(kinds))
	for _, k := range kinds {
		if f, ok := count[k]; ok {
			out[k] = f(v)
		}
	}
	return out, nil
}

// PlaceTree returns every visible place without its texts and envelope.
func (s *Store) PlaceTree(ctx context.Context, v store.Visibility) ([]store.PlaceNode, error) {
	p, err := s.places.List(ctx, store.Query{Visibility: v})
	out := make([]store.PlaceNode, len(p.Items))
	for i, x := range p.Items {
		out[i] = store.PlaceNode{ID: x.ID, Slug: x.Slug, Name: x.Name, Level: x.Level, ParentID: x.ParentID}
	}
	return out, err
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

// AshiqWeeks returns the weeks chosen since the start; nobody pins or
// excludes here.
func (s *Store) AshiqWeeks(context.Context) (domain.AshiqWeeks, error) {
	s.weeksMu.Lock()
	defer s.weeksMu.Unlock()
	return domain.AshiqWeeks{Weeks: slices.Clone(s.weeks), Excluded: []string{}}, nil
}

// SetAshiqWeek records the choice of a week.
func (s *Store) SetAshiqWeek(_ context.Context, week, ashiqID string) error {
	s.weeksMu.Lock()
	defer s.weeksMu.Unlock()
	s.weeks = slices.DeleteFunc(s.weeks, func(w domain.AshiqWeek) bool { return w.Week == week })
	s.weeks = append(s.weeks, domain.AshiqWeek{Week: week, AshiqID: ashiqID})
	slices.SortFunc(s.weeks, func(a, b domain.AshiqWeek) int { return strings.Compare(a.Week, b.Week) })
	return nil
}

// Featured returns the editors' home page selection.
func (s *Store) Featured(context.Context) (domain.Featured, error) { return s.featured, nil }

// Ping always succeeds: the data lives in process memory.
func (s *Store) Ping(context.Context) error { return nil }
