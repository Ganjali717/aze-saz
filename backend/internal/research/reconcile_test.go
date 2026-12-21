package research

import (
	"context"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// fakeDB holds (kind, id) → slug of stored items.
type fakeDB map[domain.Ref]string

func (f fakeDB) ExistingSlugs(_ context.Context, k domain.Kind, ids []string) (map[string]string, error) {
	out := map[string]string{}
	for _, id := range ids {
		if s, ok := f[domain.Ref{Kind: k, ID: id}]; ok {
			out[id] = s
		}
	}
	return out, nil
}

func (f fakeDB) SlugOwners(_ context.Context, k domain.Kind, slugs []string) (map[string]string, error) {
	out := map[string]string{}
	for ref, s := range f {
		for _, want := range slugs {
			if ref.Kind == k && strings.EqualFold(s, want) {
				out[strings.ToLower(s)] = ref.ID
			}
		}
	}
	return out, nil
}

func (f fakeDB) ExistingRefs(_ context.Context, refs []domain.Ref) (map[domain.Ref]bool, error) {
	out := map[domain.Ref]bool{}
	for _, r := range refs {
		if _, ok := f[r]; ok {
			out[r] = true
		}
	}
	return out, nil
}

func TestReconcile(t *testing.T) {
	db := fakeDB{
		{Kind: domain.KindPage, ID: "page-asiq-meclisleri"}: "goyce-asiq-meclisleri", // seed page: keeps its URL
		{Kind: domain.KindHava, ID: "hava-other"}:           "bahari",                // slug taken by another hava
		{Kind: domain.KindHava, ID: "hava-x"}:               "bahari-2",              // and the next one too
		{Kind: domain.KindAshiq, ID: "ashiq-seed"}:          "asiq-seed",
	}
	d := store.Dataset{
		Pages:  []domain.Page{{ID: "page-asiq-meclisleri", Slug: "asiq-meclisleri"}},
		Havas:  []domain.Hava{{ID: "hava-bahari", Slug: "bahari"}},
		Ashiqs: []domain.Ashiq{{ID: "ashiq-new", Slug: "new"}},
		Relations: []domain.Relation{
			{ID: "r-ok", Type: domain.RelCreated, From: domain.Ref{Kind: domain.KindAshiq, ID: "ashiq-new"}, To: domain.Ref{Kind: domain.KindHava, ID: "hava-bahari"}},
			{ID: "r-db", Type: domain.RelTeacherOf, From: domain.Ref{Kind: domain.KindAshiq, ID: "ashiq-seed"}, To: domain.Ref{Kind: domain.KindAshiq, ID: "ashiq-new"}},
			{ID: "r-gone", Type: domain.RelTeacherOf, From: domain.Ref{Kind: domain.KindAshiq, ID: "ashiq-nowhere"}, To: domain.Ref{Kind: domain.KindAshiq, ID: "ashiq-new"}},
		},
	}
	var rep Report
	if err := Reconcile(context.Background(), &d, &rep, db); err != nil {
		t.Fatal(err)
	}
	if got := d.Pages[0].Slug; got != "goyce-asiq-meclisleri" {
		t.Errorf("existing page slug = %s, want kept", got)
	}
	if got := d.Havas[0].Slug; got != "bahari-3" {
		t.Errorf("taken hava slug = %s, want bahari-3", got)
	}
	if rep.RenamedSlugs != 1 || rep.MissingRelationEnds != 1 || len(d.Relations) != 2 || rep.Relations != 2 {
		t.Errorf("report %+v, relations %v", rep, d.Relations)
	}
}
