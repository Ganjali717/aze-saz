package memory

import (
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// index resolves ids to slugs and walks relations while the store is built,
// so relation-based filter fields (performer, author, …) can be precomputed.
type index struct {
	slugByID  map[domain.Kind]map[string]string
	parentOf  map[string]*string
	relations []domain.Relation
}

func newIndex(d store.Dataset) *index {
	ix := &index{slugByID: map[domain.Kind]map[string]string{}, parentOf: map[string]*string{}, relations: d.Relations}
	add := func(k domain.Kind, id, slug string) {
		if ix.slugByID[k] == nil {
			ix.slugByID[k] = map[string]string{}
		}
		ix.slugByID[k][id] = slug
	}
	for _, a := range d.Ashiqs {
		add(domain.KindAshiq, a.ID, a.Slug)
	}
	for _, h := range d.Havas {
		add(domain.KindHava, h.ID, h.Slug)
	}
	for _, p := range d.Places {
		add(domain.KindPlace, p.ID, p.Slug)
		ix.parentOf[p.ID] = p.ParentID
	}
	return ix
}

// slugs maps ids of kind k to slugs, skipping unknown ids.
func (ix *index) slugs(k domain.Kind, ids []string) []string {
	out := make([]string, 0, len(ids))
	for _, id := range ids {
		if s, ok := ix.slugByID[k][id]; ok {
			out = append(out, s)
		}
	}
	return out
}

// from returns the ids of items related *to* (kind, id) by the given types,
// i.e. the From side of relations whose To is (kind, id).
func (ix *index) from(kind domain.Kind, id string, types ...domain.RelationType) []string {
	var out []string
	for _, r := range ix.relations {
		if r.To.Kind == kind && r.To.ID == id && hasType(types, r.Type) {
			out = append(out, r.From.ID)
		}
	}
	return out
}

// to returns the ids of items (kind, id) points at by the given types.
func (ix *index) to(kind domain.Kind, id string, types ...domain.RelationType) []string {
	var out []string
	for _, r := range ix.relations {
		if r.From.Kind == kind && r.From.ID == id && hasType(types, r.Type) {
			out = append(out, r.To.ID)
		}
	}
	return out
}

// placeChainSlugs returns the slugs of a place and all its ancestors, so a
// filter by mahal also matches ashiqs of its villages.
func (ix *index) placeChainSlugs(id *string) []string {
	var ids []string
	for seen := map[string]bool{}; id != nil && !seen[*id]; id = ix.parentOf[*id] {
		seen[*id] = true
		ids = append(ids, *id)
	}
	return ix.slugs(domain.KindPlace, ids)
}

func hasType(types []domain.RelationType, t domain.RelationType) bool {
	for _, x := range types {
		if x == t {
			return true
		}
	}
	return false
}
