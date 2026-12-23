package postgres_test

import (
	"context"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/seed"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
)

// TestPurgeSamples: every is_sample row goes, with its relations; real
// items stay (EM 23.12: staging must hold 0 «Nümunə» items).
func TestPurgeSamples(t *testing.T) {
	ctx := context.Background()
	d, err := seed.Load()
	if err != nil {
		t.Fatal(err)
	}
	pool := fresh(t, d)
	var samples, real int
	if err := pool.QueryRow(ctx, `SELECT count(*) FILTER (WHERE is_sample), count(*) FILTER (WHERE NOT is_sample) FROM items`).Scan(&samples, &real); err != nil {
		t.Fatal(err)
	}
	if samples == 0 {
		t.Fatal("the seed has no sample items to purge")
	}
	if _, err := pool.Exec(ctx, `UPDATE featured_slots SET ashiq_ids = ARRAY(SELECT id FROM items WHERE kind = 'ashiq' AND is_sample LIMIT 2)`); err != nil {
		t.Fatal(err)
	}
	var deleted []string
	rep, err := postgres.PurgeSamples(ctx, pool, func(_ context.Context, bucket, key string) error {
		deleted = append(deleted, bucket+"/"+key)
		return nil
	})
	if err != nil || rep.Items != samples {
		t.Fatalf("purge: %+v %v (samples %d)", rep, err, samples)
	}
	var left, kept, dangling, featured int
	_ = pool.QueryRow(ctx, `SELECT count(*) FILTER (WHERE is_sample), count(*) FILTER (WHERE NOT is_sample) FROM items`).Scan(&left, &kept)
	_ = pool.QueryRow(ctx, `SELECT count(*) FROM relations r WHERE NOT EXISTS (SELECT 1 FROM items i WHERE i.kind = r.from_kind AND i.id = r.from_id)
		OR NOT EXISTS (SELECT 1 FROM items i WHERE i.kind = r.to_kind AND i.id = r.to_id)`).Scan(&dangling)
	_ = pool.QueryRow(ctx, `SELECT coalesce(cardinality(ashiq_ids), 0) FROM featured_slots`).Scan(&featured)
	if left != 0 || kept != real || dangling != 0 || featured != 0 {
		t.Fatalf("after purge: %d samples left, %d of %d real kept, %d dangling relations, %d featured", left, kept, real, dangling, featured)
	}
	if again, err := postgres.PurgeSamples(ctx, pool, nil); err != nil || again.Items != 0 {
		t.Fatalf("second purge: %+v %v", again, err)
	}
}
