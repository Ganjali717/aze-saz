package postgres_test

import (
	"context"
	"slices"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/seed"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
)

// TestReferenceSync: the reference lists are added to an empty database,
// a second run adds nothing, and an editor's renamed label stays.
func TestReferenceSync(t *testing.T) {
	ctx := context.Background()
	pool := fresh(t, store.Dataset{})
	terms, err := seed.Reference()
	if err != nil || len(terms) == 0 {
		t.Fatalf("reference: %v %d", err, len(terms))
	}
	added, err := postgres.SyncReference(ctx, pool, terms)
	if err != nil || added != len(terms) {
		t.Fatalf("first sync: %d of %d, %v", added, len(terms), err)
	}
	if _, err := pool.Exec(ctx, `UPDATE taxonomies SET label_az = 'Redaktorun adı' WHERE kind = 'media_type' AND slug = 'konsert'`); err != nil {
		t.Fatal(err)
	}
	if added, err := postgres.SyncReference(ctx, pool, terms); err != nil || added != 0 {
		t.Fatalf("second sync: %d, %v", added, err)
	}
	got, err := postgres.New(pool).Taxonomies(ctx, domain.TaxMediaType)
	if err != nil {
		t.Fatal(err)
	}
	for _, x := range got {
		if x.Slug == "konsert" && x.Label.AZ != "Redaktorun adı" {
			t.Fatalf("label renamed back: %q", x.Label.AZ)
		}
	}
}

// TestItemsSync: the saz is there after the first start of any environment,
// is no sample, and what the editors do with it is final.
func TestItemsSync(t *testing.T) {
	ctx := context.Background()
	pool := fresh(t, store.Dataset{})
	items, err := seed.Items()
	if err != nil {
		t.Fatal(err)
	}
	sync := func(want int) {
		t.Helper()
		if n, err := postgres.SyncItems(ctx, pool, items); err != nil || n != want {
			t.Fatalf("added %d, want %d: %v", n, want, err)
		}
	}
	exec := func(sql string) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	// The others came later (Ganjali 25.12, 26.12): an environment that has the
	// saz already gets them alone, and the saz stays as it is.
	all := items
	items.Instruments = slices.DeleteFunc(slices.Clone(all.Instruments), func(i domain.Instrument) bool { return i.Slug != "saz" })
	sync(1)
	exec(`UPDATE instruments SET history = 'Redaktorun tarixi'`)
	items = all
	sync(len(all.Instruments) - 1)
	balaban, err := postgres.New(pool).Instruments().BySlug(ctx, "balaban", store.PublicOnly)
	if err != nil || balaban.IsSample || len(balaban.Parts) != 5 || balaban.Rights != domain.RightsOpen || balaban.SourceStatus != domain.SrcChecking || len(balaban.SourceIDs) != 2 {
		t.Fatalf("balaban: %+v %v", balaban, err)
	}
	zurna, err := postgres.New(pool).Instruments().BySlug(ctx, "zurna", store.PublicOnly)
	if err != nil || zurna.IsSample || len(zurna.Parts) != 6 || zurna.Rights != domain.RightsOpen || zurna.SourceStatus != domain.SrcChecking || len(zurna.SourceIDs) != 3 {
		t.Fatalf("zurna: %+v %v", zurna, err)
	}
	nagara, err := postgres.New(pool).Instruments().BySlug(ctx, "nagara", store.PublicOnly)
	if err != nil || nagara.IsSample || len(nagara.Parts) != 6 || nagara.Rights != domain.RightsOpen || nagara.SourceStatus != domain.SrcChecking || len(nagara.SourceIDs) != 2 {
		t.Fatalf("nagara: %+v %v", nagara, err)
	}
	if n, err := postgres.New(pool).Instruments().BySlug(ctx, "saz", store.PublicOnly); err != nil || n.History == nil || *n.History != "Redaktorun tarixi" {
		t.Fatalf("the saz was written over: %v", err)
	}
	exec(`DELETE FROM items WHERE kind = 'instrument' AND id <> 'instrument-saz'`)
	items.Instruments = items.Instruments[:1]
	sync(0)
	saz, err := postgres.New(pool).Instruments().BySlug(ctx, "saz", store.PublicOnly)
	if err != nil || saz.IsSample || len(saz.Parts) != 6 || saz.Summary == nil || saz.Description == nil {
		t.Fatalf("saz: %+v %v", saz, err)
	}
	if src, err := postgres.New(pool).Sources().ByIDs(ctx, saz.SourceIDs, store.PublicOnly); err != nil || len(src) != 1 {
		t.Fatalf("its source: %v %v", src, err)
	}

	exec(`UPDATE instruments SET summary = 'Redaktorun mətni'`)
	exec(`UPDATE items SET workflow = 'archived' WHERE kind = 'instrument'`)
	sync(0)
	var summary string
	if err := pool.QueryRow(ctx, `SELECT summary FROM instruments WHERE id = 'instrument-saz'`).Scan(&summary); err != nil || summary != "Redaktorun mətni" {
		t.Fatalf("edited text: %q %v", summary, err)
	}

	// Another record at the address.
	exec(`DELETE FROM items WHERE kind = 'instrument'`)
	other := items.Instruments[0]
	other.ID = "instrument-other"
	if _, err := postgres.Import(ctx, pool, store.Dataset{Instruments: []domain.Instrument{other}}); err != nil {
		t.Fatal(err)
	}
	sync(0)

	exec(`DELETE FROM items WHERE kind = 'instrument'`)
	exec(`INSERT INTO trash (kind, id, title, actor_email, deleted_at, doc) VALUES ('instrument', 'instrument-saz', 'Saz', '', now(), '{}')`)
	sync(0)
	exec(`DELETE FROM trash`)
	exec(`INSERT INTO audit_log (action, entity_kind, entity_id) VALUES ('item_purged', 'instrument', 'instrument-saz')`)
	sync(0)
	exec(`DELETE FROM audit_log`)
	sync(1)
}
