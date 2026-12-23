package seed

import (
	"errors"
	"fmt"
	"slices"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// Validate checks that a dataset is internally consistent: unique ids and
// slugs, every reference resolves, enum values are known, every reference list
// ends with exactly one "Digər", and every published item satisfies the
// publication guard (a source and settled rights). The API refuses to start
// on an invalid seed.
func Validate(d store.Dataset) error {
	v := &validator{ids: map[domain.Kind]map[string]bool{}, tax: map[domain.TaxonomyKind]map[string]bool{}}
	v.taxonomies(d.Taxonomies)

	for _, s := range d.Sources {
		v.item(domain.KindSource, s.ID, s.ID, s.Editorial, false)
	}
	for _, p := range d.Places {
		v.item(domain.KindPlace, p.ID, p.Slug, p.Editorial, true)
		enumOf(v, "place level", p.Level, domain.LevelMahal, domain.LevelRayon, domain.LevelKend)
	}
	for _, a := range d.Ashiqs {
		v.item(domain.KindAshiq, a.ID, a.Slug, a.Editorial, true)
		enumOf(v, "ashiq role", a.Role, domain.RoleUstad, domain.RoleSenetkar, domain.RoleIfaci)
		for _, g := range a.Genres {
			v.term(domain.TaxPoemGenre, g, a.ID)
		}
	}
	for _, h := range d.Havas {
		v.item(domain.KindHava, h.ID, h.Slug, h.Editorial, true)
		for _, f := range h.Features {
			enumOf(v, "hava feature", f, domain.FeatAudio, domain.FeatVideo, domain.FeatNotation, domain.FeatScholarly)
		}
	}
	for _, p := range d.Poems {
		v.item(domain.KindPoem, p.ID, p.Slug, p.Editorial, true)
		v.term(domain.TaxPoemGenre, p.Genre, p.ID)
	}
	for _, p := range d.Publications {
		v.item(domain.KindPublication, p.ID, p.Slug, p.Editorial, true)
		v.term(domain.TaxPubType, p.Type, p.ID)
	}
	for _, m := range d.Media {
		v.item(domain.KindMedia, m.ID, m.Slug, m.Editorial, true)
		v.term(domain.TaxMediaType, m.Type, m.ID)
		enumOf(v, "media kind", m.Kind, domain.MediaAudio, domain.MediaVideo, domain.MediaImage, domain.MediaDocument)
	}
	for _, n := range d.Notations {
		v.item(domain.KindNotation, n.ID, n.Slug, n.Editorial, true)
	}
	for _, a := range d.Archive {
		v.item(domain.KindArchive, a.ID, a.Slug, a.Editorial, true)
		v.term(domain.TaxArchiveType, a.Type, a.ID)
	}
	for _, l := range d.Lessons {
		v.item(domain.KindLesson, l.ID, l.Slug, l.Editorial, true)
		v.term(domain.TaxLessonCategory, l.Category, l.ID)
	}
	for _, n := range d.News {
		v.item(domain.KindNews, n.ID, n.Slug, n.Editorial, true)
		v.term(domain.TaxNewsCategory, n.Category, n.ID)
	}
	for _, p := range d.Pages {
		v.item(domain.KindPage, p.ID, p.Slug, p.Editorial, true)
		enumOf(v, "page section", p.Section, domain.SectionGoyce, domain.SectionHaqqinda)
	}
	for _, g := range d.Glossary {
		v.item(domain.KindGlossary, g.ID, g.Slug, g.Editorial, true)
	}
	for _, i := range d.Instruments {
		v.item(domain.KindInstrument, i.ID, i.Slug, i.Editorial, true)
	}

	// References, checked once every id is known.
	for _, p := range d.Places {
		if p.ParentID != nil {
			v.ref(domain.KindPlace, *p.ParentID, "parent of "+p.ID)
		}
	}
	v.placeCycles(d.Places)
	for _, a := range d.Ashiqs {
		if a.PlaceID != nil {
			v.ref(domain.KindPlace, *a.PlaceID, "place of "+a.ID)
		}
	}
	for _, n := range d.Notations {
		v.ref(domain.KindHava, n.HavaID, "hava of "+n.ID)
	}
	for _, s := range v.citedSources {
		v.ref(domain.KindSource, s, "cited source")
	}
	for _, r := range d.Relations {
		if !r.Valid() {
			v.fail("relation %s: %s cannot link %s to %s", r.ID, r.Type, r.From.Kind, r.To.Kind)
		}
		v.ref(r.From.Kind, r.From.ID, "relation "+r.ID)
		v.ref(r.To.Kind, r.To.ID, "relation "+r.ID)
		enumOf(v, "relation status", r.Status, domain.SourceStatuses...)
		if r.SourceID != nil {
			v.ref(domain.KindSource, *r.SourceID, "relation "+r.ID)
		}
	}
	for _, id := range d.Featured.AshiqIDs {
		v.ref(domain.KindAshiq, id, "featured ashiq")
	}
	for _, id := range d.Featured.HavaIDs {
		v.ref(domain.KindHava, id, "featured hava")
	}
	if w := d.Featured.HavaOfWeek; w != nil {
		v.ref(domain.KindHava, w.HavaID, "hava of the week")
	}
	return errors.Join(v.errs...)
}

type validator struct {
	ids          map[domain.Kind]map[string]bool
	slugs        map[domain.Kind]map[string]bool
	tax          map[domain.TaxonomyKind]map[string]bool
	citedSources []string
	errs         []error
}

func (v *validator) fail(format string, args ...any) {
	v.errs = append(v.errs, fmt.Errorf(format, args...))
}

func (v *validator) item(k domain.Kind, id, slug string, e domain.Editorial, cites bool) {
	if v.slugs == nil {
		v.slugs = map[domain.Kind]map[string]bool{}
	}
	if v.ids[k] == nil {
		v.ids[k], v.slugs[k] = map[string]bool{}, map[string]bool{}
	}
	switch {
	case id == "" || slug == "":
		v.fail("%s %q: empty id or slug", k, id)
	case v.ids[k][id]:
		v.fail("%s: duplicate id %q", k, id)
	case v.slugs[k][slug]:
		v.fail("%s: duplicate slug %q", k, slug)
	}
	v.ids[k][id], v.slugs[k][slug] = true, true
	enumOf(v, "source status", e.SourceStatus, domain.SourceStatuses...)
	enumOf(v, "rights", e.Rights, domain.AllRights...)
	enumOf(v, "workflow", e.Workflow, domain.Workflows...)
	if !cites {
		return
	}
	v.citedSources = append(v.citedSources, e.SourceIDs...)
	if e.Published() {
		if len(e.SourceIDs) == 0 {
			v.fail("%s %q: published without a source", k, id)
		}
		if e.Rights == domain.RightsUnknown || e.Rights == domain.RightsPending {
			v.fail("%s %q: published with rights %q", k, id, e.Rights)
		}
	}
}

func (v *validator) taxonomies(terms []domain.Taxonomy) {
	others := map[domain.TaxonomyKind]int{}
	for _, t := range terms {
		if v.tax[t.Kind] == nil {
			v.tax[t.Kind] = map[string]bool{}
		}
		if v.tax[t.Kind][t.Slug] {
			v.fail("taxonomy %s: duplicate slug %q", t.Kind, t.Slug)
		}
		v.tax[t.Kind][t.Slug] = true
		if t.IsOther {
			others[t.Kind]++
		} else if want := search.Slug(t.Label.AZ); t.Slug != want {
			v.fail("taxonomy %s: slug %q, want %q from label %q", t.Kind, t.Slug, want, t.Label.AZ)
		}
	}
	for _, k := range domain.TaxonomyKinds {
		if others[k] != 1 {
			v.fail("taxonomy %s: has %d \"Digər\" terms, want exactly 1", k, others[k])
		}
	}
}

func (v *validator) term(k domain.TaxonomyKind, slug, owner string) {
	if !v.tax[k][slug] {
		v.fail("%s: unknown %s %q", owner, k, slug)
	}
}

func (v *validator) ref(k domain.Kind, id, what string) {
	if !v.ids[k][id] {
		v.fail("%s: unknown %s %q", what, k, id)
	}
}

func (v *validator) placeCycles(places []domain.Place) {
	parent := map[string]*string{}
	for _, p := range places {
		parent[p.ID] = p.ParentID
	}
	for _, p := range places {
		var seen []string
		for id := &p.ID; id != nil; id = parent[*id] {
			if slices.Contains(seen, *id) {
				v.fail("place %q: parent cycle", p.ID)
				break
			}
			seen = append(seen, *id)
		}
	}
}

// enumOf records an error when got is not one of allowed.
func enumOf[T comparable](v *validator, what string, got T, allowed ...T) {
	if !slices.Contains(allowed, got) {
		v.fail("unknown %s %v", what, got)
	}
}
