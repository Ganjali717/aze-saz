// Tests against a real PostgreSQL 18. They run when TEST_DATABASE_URL points
// at a database the migrator role owns (CI starts one in Docker; locally:
// `make test-pg`), and are skipped otherwise. Each test rebuilds the schema
// from the embedded migrations, so the database must be disposable.
package postgres_test

import (
	"context"
	"encoding/json"
	"os"
	"slices"
	"sort"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/seed"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/derive"
	"github.com/Ganjali717/aze-saz/backend/internal/store/memory"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
	"github.com/Ganjali717/aze-saz/backend/internal/store/storetest"
	"github.com/Ganjali717/aze-saz/backend/migrations"
)

func dsn(t *testing.T) string {
	t.Helper()
	v := os.Getenv("TEST_DATABASE_URL")
	if v == "" {
		t.Skip("TEST_DATABASE_URL is not set: PostgreSQL tests skipped")
	}
	return v
}

// fresh drops every migration and applies them again, then loads d.
func fresh(t *testing.T, d store.Dataset) *pgxpool.Pool {
	t.Helper()
	ctx := context.Background()
	url := dsn(t)
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal("bad TEST_DATABASE_URL") // never print the DSN
	}
	sqlDB := stdlib.OpenDB(*cfg.ConnConfig)
	defer func() { _ = sqlDB.Close() }()
	p, err := goose.NewProvider(goose.DialectPostgres, sqlDB, migrations.FS)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := p.DownTo(ctx, 0); err != nil {
		t.Fatal(err)
	}
	// Leave an empty database behind: the next test, or the CI step that
	// seeds this database after the tests, must not see this test's rows.
	// Registered first, so it runs after the pool below is closed.
	t.Cleanup(func() {
		db := stdlib.OpenDB(*cfg.ConnConfig)
		defer func() { _ = db.Close() }()
		down, err := goose.NewProvider(goose.DialectPostgres, db, migrations.FS)
		if err == nil {
			_, err = down.DownTo(context.Background(), 0)
		}
		if err != nil {
			t.Errorf("cleanup: %v", err)
		}
	})
	if _, err := postgres.Migrate(ctx, url, "up"); err != nil {
		t.Fatal(err)
	}
	pool, err := postgres.Connect(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if _, err := postgres.Load(ctx, pool, d); err != nil {
		t.Fatal(err)
	}
	return pool
}

func TestStoreContract(t *testing.T) {
	storetest.Run(t, func(t *testing.T, d store.Dataset) store.Store { return postgres.New(fresh(t, d)) })
}

// item_fields must hold exactly what derive computes for every item (EM,
// M1.5 plan): both adapters filter on the same values.
func TestItemFieldsEqualDerive(t *testing.T) {
	ctx := context.Background()
	d := storetest.Fixture()
	pool := fresh(t, d)
	rows, err := pool.Query(ctx, `SELECT kind, item_id, field, value FROM item_fields`)
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for rows.Next() {
		var k, id, f, v string
		if err := rows.Scan(&k, &id, &f, &v); err != nil {
			t.Fatal(err)
		}
		got = append(got, k+"/"+id+"/"+f+"="+v)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	var want []string
	for _, r := range derive.All(d) {
		for f, vs := range r.Fields {
			for _, v := range vs {
				want = append(want, string(r.Kind)+"/"+r.ID+"/"+f+"="+v)
			}
		}
	}
	sort.Strings(got)
	sort.Strings(want)
	want = slices.Compact(want)
	if !slices.Equal(got, want) {
		t.Errorf("item_fields differ from derive:\n got %v\nwant %v", got, want)
	}
}

func count(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) int {
	t.Helper()
	var n int
	if err := pool.QueryRow(context.Background(), sql, args...).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

// Deleting an item leaves nothing behind: typed row, item_fields and its
// relations go with it (FK ON DELETE CASCADE).
func TestDeleteCascades(t *testing.T) {
	ctx := context.Background()
	d := storetest.Fixture()
	pool := fresh(t, d)
	s := postgres.New(pool)
	var victim domain.Ashiq
	for _, a := range d.Ashiqs {
		if count(t, pool, `SELECT count(*) FROM relations WHERE (from_kind='ashiq' AND from_id=$1) OR (to_kind='ashiq' AND to_id=$1)`, a.ID) > 0 {
			victim = a
			break
		}
	}
	if victim.ID == "" {
		t.Fatal("fixture has no ashiq with relations")
	}
	if count(t, pool, `SELECT count(*) FROM item_fields WHERE kind='ashiq' AND item_id=$1`, victim.ID) == 0 {
		t.Fatal("fixture ashiq has no item_fields")
	}
	if err := s.Delete(ctx, domain.KindAshiq, victim.ID); err != nil {
		t.Fatal(err)
	}
	for name, sql := range map[string]string{
		"items":       `SELECT count(*) FROM items WHERE kind='ashiq' AND id=$1`,
		"ashiqs":      `SELECT count(*) FROM ashiqs WHERE id=$1`,
		"item_fields": `SELECT count(*) FROM item_fields WHERE kind='ashiq' AND item_id=$1`,
		"relations":   `SELECT count(*) FROM relations WHERE (from_kind='ashiq' AND from_id=$1) OR (to_kind='ashiq' AND to_id=$1)`,
	} {
		if n := count(t, pool, sql, victim.ID); n != 0 {
			t.Errorf("%s still has %d rows for %s", name, n, victim.ID)
		}
	}
	if err := s.Delete(ctx, domain.KindAshiq, victim.ID); err != store.ErrNotFound {
		t.Errorf("second delete: %v, want ErrNotFound", err)
	}
}

// Load is an upsert: running it again changes no counts, and changed
// derived values are rewritten in the same transaction.
func TestLoadIsIdempotentAndRewritesFields(t *testing.T) {
	ctx := context.Background()
	d := storetest.Fixture()
	pool := fresh(t, d)
	tables := []string{"items", "item_fields", "relations", "taxonomies", "ashiqs", "havas"}
	before := map[string]int{}
	for _, tb := range tables {
		before[tb] = count(t, pool, "SELECT count(*) FROM "+tb)
	}
	if _, err := postgres.Load(ctx, pool, d); err != nil {
		t.Fatal(err)
	}
	for _, tb := range tables {
		if n := count(t, pool, "SELECT count(*) FROM "+tb); n != before[tb] {
			t.Errorf("%s: %d rows after reload, want %d", tb, n, before[tb])
		}
	}
	// Change one ashiq's period: its item_fields follow.
	a := d.Ashiqs[0]
	a.Period = "Test dövrü"
	d.Ashiqs[0] = a
	if _, err := postgres.Load(ctx, pool, d); err != nil {
		t.Fatal(err)
	}
	if n := count(t, pool, `SELECT count(*) FROM item_fields WHERE kind='ashiq' AND item_id=$1 AND field='period' AND value='Test dövrü'`, a.ID); n != 1 {
		t.Errorf("period field not rewritten: %d rows", n)
	}
}

func TestMigrateDownAndUp(t *testing.T) {
	ctx := context.Background()
	url := dsn(t)
	fresh(t, store.Dataset{})
	// Every migration rolls back, one step at a time, down to an empty schema.
	for {
		res, err := postgres.Migrate(ctx, url, "down")
		if err != nil || res.To != res.From-1 {
			t.Fatalf("down: %+v %v", res, err)
		}
		if res.To == 0 {
			break
		}
	}
	res, err := postgres.Migrate(ctx, url, "up")
	if err != nil || res.From != 0 || res.To < 1 || len(res.Applied) == 0 {
		t.Fatalf("up: %+v %v", res, err)
	}
	cur, latest, err := postgres.Version(ctx, url)
	if err != nil || cur != latest {
		t.Fatalf("version %d/%d %v", cur, latest, err)
	}
}

// The application role reads and writes data but cannot change the schema
// (ADR-0002). Runs when TEST_APP_DATABASE_URL (goyce_app) is set.
func TestAppRoleHasNoDDL(t *testing.T) {
	appURL := os.Getenv("TEST_APP_DATABASE_URL")
	if appURL == "" {
		t.Skip("TEST_APP_DATABASE_URL is not set")
	}
	fresh(t, storetest.Fixture())
	ctx := context.Background()
	pool, err := postgres.Connect(ctx, appURL)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if count(t, pool, `SELECT count(*) FROM items`) == 0 {
		t.Error("app role sees no items")
	}
	for _, ddl := range []string{`CREATE TABLE x (id int)`, `DROP TABLE items`, `ALTER TABLE items ADD COLUMN x int`} {
		_, err := pool.Exec(ctx, ddl)
		if err == nil || !strings.Contains(err.Error(), "SQLSTATE 42") {
			t.Errorf("%s: want a privilege error, got %v", ddl, err)
		}
	}
}

// The public API answers the same on PostgreSQL as on the memory store for
// the real seed: catalog methods compared as JSON.
func TestCatalogParityWithMemory(t *testing.T) {
	ctx := context.Background()
	d, err := seed.Load()
	if err != nil {
		t.Fatal(err)
	}
	pg := service.NewCatalog(postgres.New(fresh(t, d)))
	mem := service.NewCatalog(memory.New(d))
	type call struct {
		name string
		run  func(*service.Catalog) (any, error)
	}
	list := service.ListParams{Limit: 100}
	calls := []call{
		{"home", func(c *service.Catalog) (any, error) { return c.Home(ctx) }},
		{"ashiqs", func(c *service.Catalog) (any, error) { return c.Ashiqs(ctx, list) }},
		{"ashiqs role", func(c *service.Catalog) (any, error) {
			return c.Ashiqs(ctx, service.ListParams{Limit: 3, Filters: map[string]string{"role": "ustad"}})
		}},
		{"ashiqs text", func(c *service.Catalog) (any, error) {
			return c.Ashiqs(ctx, service.ListParams{Limit: 10, Q: "ələsgər"})
		}},
		{"ashiq", func(c *service.Catalog) (any, error) { return c.Ashiq(ctx, d.Ashiqs[0].Slug) }},
		{"lineage", func(c *service.Catalog) (any, error) { return c.Lineage(ctx) }},
		{"havas", func(c *service.Catalog) (any, error) { return c.Havas(ctx, list) }},
		{"hava", func(c *service.Catalog) (any, error) { return c.Hava(ctx, d.Havas[0].Slug) }},
		{"poems", func(c *service.Catalog) (any, error) { return c.Poems(ctx, list) }},
		{"publications", func(c *service.Catalog) (any, error) { return c.Publications(ctx, list) }},
		{"media", func(c *service.Catalog) (any, error) { return c.Media(ctx, list) }},
		{"places", func(c *service.Catalog) (any, error) { return c.Places(ctx, list) }},
		{"archive", func(c *service.Catalog) (any, error) { return c.Archive(ctx, list) }},
		{"news", func(c *service.Catalog) (any, error) { return c.News(ctx, list) }},
		{"sitemap", func(c *service.Catalog) (any, error) { return c.Sitemap(ctx) }},
		{"search", func(c *service.Catalog) (any, error) { return c.Search(ctx, "goyce", "", 5) }},
	}
	for _, c := range calls {
		a, errA := c.run(mem)
		b, errB := c.run(pg)
		if (errA == nil) != (errB == nil) {
			t.Errorf("%s: errors differ: memory %v, postgres %v", c.name, errA, errB)
			continue
		}
		ja, _ := json.Marshal(a)
		jb, _ := json.Marshal(b)
		if string(ja) != string(jb) {
			t.Errorf("%s differs:\nmemory   %.400s\npostgres %.400s", c.name, ja, jb)
		}
	}
}

// The one-time fill of items.no_text (00035) agrees with what derive writes.
func TestNoTextBackfill(t *testing.T) {
	ctx := context.Background()
	blank, text := " \n\t", "Dağlar"
	d := storetest.Fixture()
	for id, body := range map[string]domain.PoemText{
		"b-none":    {},
		"b-blank":   {Original: &blank, Variants: []domain.PoemVariant{{Text: blank}}},
		"b-text":    {Normalized: &text},
		"b-variant": {Published: &blank, Variants: []domain.PoemVariant{{Text: blank}, {Text: text}}},
	} {
		d.Poems = append(d.Poems, domain.Poem{ID: id, Slug: id, Title: id, SortKey: id, Genre: "qosma", Chapters: []string{}, Text: body,
			Editorial: domain.Editorial{Workflow: domain.WfPublished, SourceStatus: domain.SrcConfirmed, Rights: domain.RightsOpen}})
	}
	pool := fresh(t, d)
	bare := func() string {
		var ids string
		if err := pool.QueryRow(ctx, `SELECT string_agg(id, ' ' ORDER BY id) FROM items WHERE no_text AND id LIKE 'b-%'`).Scan(&ids); err != nil {
			t.Fatal(err)
		}
		return ids
	}
	if got := bare(); got != "b-blank b-none" {
		t.Errorf("written: %s", got)
	}
	cfg, err := pgxpool.ParseConfig(dsn(t))
	if err != nil {
		t.Fatal("bad TEST_DATABASE_URL")
	}
	sqlDB := stdlib.OpenDB(*cfg.ConnConfig)
	defer func() { _ = sqlDB.Close() }()
	p, err := goose.NewProvider(goose.DialectPostgres, sqlDB, migrations.FS)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := p.DownTo(ctx, 34); err != nil {
		t.Fatal(err)
	}
	if _, err := p.UpTo(ctx, 35); err != nil {
		t.Fatal(err)
	}
	if got := bare(); got != "b-blank b-none" {
		t.Errorf("filled in by the migration: %s", got)
	}
}
