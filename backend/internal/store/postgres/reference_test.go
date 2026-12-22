package postgres_test

import (
	"context"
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
