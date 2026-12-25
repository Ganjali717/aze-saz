package main

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
	"github.com/Ganjali717/aze-saz/backend/migrations"
)

// testDB is an empty database of the current schema, emptied afterwards.
// Runs in the postgres job of CI (it has ffmpeg as well).
func testDB(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL is not set")
	}
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal("bad TEST_DATABASE_URL")
	}
	ctx := context.Background()
	down := func() {
		db := stdlib.OpenDB(*cfg.ConnConfig)
		defer func() { _ = db.Close() }()
		p, err := goose.NewProvider(goose.DialectPostgres, db, migrations.FS)
		if err == nil {
			_, err = p.DownTo(ctx, 0)
		}
		if err != nil {
			t.Fatal(err)
		}
	}
	down()
	t.Cleanup(down)
	if _, err := postgres.Migrate(ctx, url, "up"); err != nil {
		t.Fatal(err)
	}
	pool, err := postgres.Connect(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}

// The whole way of staging's bug (24.12): a file sent while the rights are
// not known, the editor opens them, the worker makes files.audio; closed
// again, the public copy is gone. One upload only.
func TestRightsChangeThroughWorker(t *testing.T) {
	pool := testDB(t)
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg not installed")
	}
	ctx := context.Background()
	quiet := slog.New(slog.NewTextHandler(io.Discard, nil))
	repo := postgres.NewCMS(pool)
	st, q := storage.NewFake(), t.TempDir()
	names := storage.Names{Public: "goyce-public", Protected: "goyce-protected", Masters: "goyce-masters"}
	m := &mediaStack{store: st, repo: repo.Media(), cms: repo, content: postgres.New(pool),
		pipeline: &media.Pipeline{Store: st, Buckets: names, Repo: repo.Media(), Quarantine: q, Logger: quiet}}
	m.urls = media.URLs{PublicBase: "https://cdn.example", Buckets: names, Now: time.Now, Files: m.repo.Files}
	keys, err := auth.ParseKeys(strings.Repeat("7c", 32))
	if err != nil {
		t.Fatal(err)
	}
	svc := cms.NewService(repo, repo, repo, keys, quiet)
	svc.SetRightsQueue(func(ctx context.Context, id string) error { _, err := m.repo.QueueRights(ctx, id, names); return err })
	uid, err := repo.CreateUser(ctx, "boss@test.az", "$argon2id$x", []byte("x"), cms.RoleSuperAdmin)
	if err != nil {
		t.Fatal(err)
	}
	boss := cms.Principal{UserID: uid, Email: "boss@test.az", Role: cms.RoleSuperAdmin}
	doc := cms.ItemDoc{Kind: domain.KindMedia, Editorial: cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsUnknown, SourceIDs: []string{}},
		Fields: json.RawMessage(`{"slug":"hava","title":"Hava","kind":"audio","type":"diger"}`)}
	doc, err = svc.Save(ctx, boss, doc, true)
	if err != nil {
		t.Fatal(err)
	}
	upload := filepath.Join(q, "up.wav")
	if out, err := exec.Command("ffmpeg", "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", "sine=duration=2", upload).CombinedOutput(); err != nil {
		t.Fatalf("%v %s", err, out)
	}
	if err := m.repo.SetJob(ctx, doc.ID, "queued", "", "up.wav", "hava.wav"); err != nil {
		t.Fatal(err)
	}
	audio := func() *domain.AudioFile {
		t.Helper()
		m.work(ctx, quiet, true)
		it, err := m.item(ctx, doc.ID)
		if err != nil {
			t.Fatal(err)
		}
		files, err := m.urls.For(ctx, []domain.MediaAsset{it})
		if err != nil {
			t.Fatal(err)
		}
		if job, _, err := m.repo.JobOf(ctx, doc.ID); err != nil || job.Status != "ready" || job.OriginalName != "hava.wav" {
			t.Fatalf("job: %+v %v", job, err)
		}
		if f := files[doc.ID]; f != nil {
			return f.Audio
		}
		return nil
	}
	copies := func() (n int) {
		for _, k := range st.Keys() {
			if !strings.HasPrefix(k, names.Masters+"/") {
				n++
			}
		}
		return n
	}
	if audio() != nil || copies() != 0 {
		t.Fatal("a copy for visitors before the rights are known")
	}
	rights := func(r domain.Rights) {
		t.Helper()
		doc.Editorial.Rights = r
		if doc, err = svc.Save(ctx, boss, doc, false); err != nil {
			t.Fatal(err)
		}
	}

	rights(domain.RightsOpen)
	if job, _, _ := m.repo.JobOf(ctx, doc.ID); job.Status != "queued" {
		t.Fatalf("not queued by the change of rights: %+v", job)
	}
	if a := audio(); a == nil || !strings.HasPrefix(a.URL, "https://cdn.example/m/") || a.DurationSec < 1.5 {
		t.Fatalf("files.audio: %+v", a)
	}
	if n, err := m.repo.QueueRights(ctx, "", names); err != nil || n != 0 {
		t.Fatalf("queued again without a reason: %d %v", n, err)
	}
	rights(domain.RightsUnknown)
	if audio() != nil || copies() != 0 {
		t.Fatalf("the public copy stayed: %v", st.Keys())
	}

	// Changed past the editor (CSV of an older version, SQL): the worker
	// finds it by itself.
	if _, err := pool.Exec(ctx, `UPDATE items SET rights = 'open' WHERE id = $1`, doc.ID); err != nil {
		t.Fatal(err)
	}
	if audio() == nil {
		t.Fatal("the worker did not notice")
	}

	// A PDF without a cover (its page could not be drawn) is not queued again
	// and again.
	if err := m.repo.ReplaceFiles(ctx, doc.ID, []domain.MediaFile{{Role: "original", Bucket: names.Masters, Key: "m/p/original.pdf", Mime: "application/pdf", Bytes: 3}}); err != nil {
		t.Fatal(err)
	}
	if n, err := m.repo.QueueRights(ctx, "", names); err != nil || n != 0 {
		t.Fatalf("a PDF is queued: %d %v", n, err)
	}
}
