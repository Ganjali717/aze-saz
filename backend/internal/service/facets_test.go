package service

import (
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// QA #226: records without a type gave the filter a button without a name.
func TestFacetsHaveNoEmptyValue(t *testing.T) {
	c := fixture(t, func(d *store.Dataset) {
		m := domain.MediaAsset{Editorial: d.Sources[0].Editorial, ID: "m-bare", Slug: "m-bare", Title: "Ruhani", SortKey: "ruhani", Kind: domain.MediaAudio}
		typed := m
		typed.ID, typed.Slug, typed.Type = "m-typed", "m-typed", "ifa"
		d.Media = append(d.Media, m, typed)
	})
	l := must[List[MediaCard]](t)(c.Media(ctx, ListParams{}))
	if l.Total < 2 || len(l.Facets[store.FieldType]) == 0 {
		t.Fatalf("%d, %+v", l.Total, l.Facets)
	}
	for f, vs := range l.Facets {
		for _, v := range vs {
			if v.Value == "" {
				t.Errorf("%s has a nameless value", f)
			}
		}
	}
}
