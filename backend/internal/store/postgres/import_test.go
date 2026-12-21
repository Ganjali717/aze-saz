package postgres_test

import (
	"context"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/research"
	"github.com/Ganjali717/aze-saz/backend/internal/seed"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
)

// TestImportResearchPackages imports both research packages on top of the
// seed, twice, and checks the M1.6 rules end to end.
func TestImportResearchPackages(t *testing.T) {
	ctx := context.Background()
	d, err := seed.Load()
	if err != nil {
		t.Fatal(err)
	}
	pool := fresh(t, d)
	st := postgres.New(pool)
	before, err := st.Ashiqs().List(ctx, store.Query{})
	if err != nil {
		t.Fatal(err)
	}
	featuredBefore, _ := st.Featured(ctx)

	var stats [2]postgres.LoadStats
	for i := range stats {
		ds, rep, err := research.Read(time.Date(2026, 12, 21, 0, 0, 0, 0, time.UTC),
			"../../../../research/wiki-goyce-ashiqs/data", "../../../../research/goyce-elmi-irs/data")
		if err != nil {
			t.Fatal(err)
		}
		if err := research.Reconcile(ctx, &ds, &rep, postgres.Lookup{Pool: pool}); err != nil {
			t.Fatal(err)
		}
		if rep.MissingRelationEnds != 0 {
			t.Errorf("run %d: %d relations lost their ends", i, rep.MissingRelationEnds)
		}
		if stats[i], err = postgres.Import(ctx, pool, ds); err != nil {
			t.Fatal(err)
		}
	}
	if stats[0] != stats[1] {
		t.Errorf("second import differs: %+v vs %+v", stats[0], stats[1])
	}
	if n := count(t, pool, `SELECT count(*) FROM items WHERE kind='ashiq'`); n != len(d.Ashiqs)+42 {
		t.Errorf("ashiqs = %d, want seed + 42", n)
	}
	if n := count(t, pool, `SELECT count(*) FROM items WHERE kind='ashiq' AND workflow <> 'draft' AND NOT is_sample`); n != 0 {
		t.Errorf("%d imported ashiqs are not drafts", n)
	}
	if n := count(t, pool, `SELECT count(*) FROM items WHERE kind='ashiq' AND NOT is_sample AND (editor_note IS NULL OR editor_note NOT LIKE '%_research%')`); n != 0 {
		t.Errorf("%d imported ashiqs without _research in editor_note", n)
	}

	// Public reads do not change; the preview shows the drafts, marked.
	after, err := st.Ashiqs().List(ctx, store.Query{})
	if err != nil {
		t.Fatal(err)
	}
	if after.Total != before.Total {
		t.Errorf("public ashiqs %d → %d: drafts leaked", before.Total, after.Total)
	}
	prev, err := store.WithPreview(st).Ashiqs().BySlug(ctx, "abbaseli", store.PublicOnly)
	if err != nil || !prev.IsDraft || prev.BirthYear == nil || *prev.BirthYear != 1913 {
		t.Errorf("preview abbaseli = %+v, %v", prev, err)
	}

	// The seed page keeps its URL; the featured slots stay.
	page, err := store.WithPreview(st).Pages().BySlug(ctx, "goyce-asiq-meclisleri", store.PublicOnly)
	if err != nil || len(page.Facts) != 7 || page.Lists[0].Key != research.ListSazTunings {
		t.Errorf("meclis page = %+v, %v", page, err)
	}
	if f, _ := st.Featured(ctx); len(f.AshiqIDs) != len(featuredBefore.AshiqIDs) {
		t.Errorf("featured changed: %+v", f)
	}
	// Places: coordinates and the village → rayon → mahal chain.
	pl, err := store.WithPreview(st).Places().BySlug(ctx, "daskend", store.PublicOnly)
	if err != nil || pl.Lat == nil || pl.ParentID == nil || *pl.ParentID != "place-basarkecer" {
		t.Errorf("daskend = %+v, %v", pl, err)
	}
	ims, err := store.WithPreview(st).Images().List(ctx, store.Query{})
	if err != nil || ims.Total == 0 {
		t.Errorf("images: %d, %v", ims.Total, err)
	}
	havas, err := store.WithPreview(st).Havas().List(ctx, store.Query{Filters: map[string]string{store.FieldRegion: research.Goyce}})
	if err != nil || havas.Total != 23 {
		t.Errorf("Göyçə havas = %d, %v", havas.Total, err)
	}
	rels, err := st.Relations(ctx, store.RelationQuery{To: &domain.Ref{Kind: domain.KindHava, ID: "hava-bahari"}})
	if err != nil || len(rels) != 1 || rels[0].Type != domain.RelCreated {
		t.Errorf("bahari relations = %+v, %v", rels, err)
	}
}
