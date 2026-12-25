package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
)

type cleanScanner struct{}

func (cleanScanner) Scan(context.Context, string) error { return nil }

// The whole way of a book: the file is sent, attached to a publication, gets
// its rights and a cover, can be read; the rights are closed and everything
// for visitors is gone. The text is never copied out of the masters.
func TestPublicationPDFThroughWorker(t *testing.T) {
	pool := testDB(t)
	for _, tool := range []string{"ffmpeg", "pdftoppm"} {
		if _, err := exec.LookPath(tool); err != nil {
			if os.Getenv("CI") != "" {
				t.Fatalf("%s is required in CI", tool)
			}
			t.Skip(tool + " not installed")
		}
	}
	ctx := context.Background()
	quiet := slog.New(slog.NewTextHandler(io.Discard, nil))
	repo := postgres.NewCMS(pool)
	st, q := storage.NewFake(), t.TempDir()
	names := storage.Names{Public: "goyce-public", Protected: "goyce-protected", Masters: "goyce-masters"}
	m := &mediaStack{store: st, repo: repo.Media(), cms: repo, content: postgres.New(pool),
		pipeline: &media.Pipeline{Store: st, Buckets: names, Repo: repo.Media(), Quarantine: q, Logger: quiet, Scanner: cleanScanner{}}}
	m.urls = media.URLs{PublicBase: "https://cdn.example", Buckets: names, Now: time.Now, Files: m.repo.Files}
	catalog := m.catalog(service.NewCatalog(m.content))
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
	save := func(kind domain.Kind, r domain.Rights, fields string) cms.ItemDoc {
		t.Helper()
		doc, err := svc.Save(ctx, boss, cms.ItemDoc{Kind: kind, Editorial: cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: r, SourceIDs: []string{}}, Fields: json.RawMessage(fields)}, true)
		if err != nil {
			t.Fatal(err)
		}
		return doc
	}
	file := save(domain.KindMedia, domain.RightsUnknown, `{"slug":"kitab-fayl","title":"Kitab","kind":"document","type":"diger"}`)
	picture := save(domain.KindMedia, domain.RightsUnknown, `{"slug":"foto","title":"Foto","kind":"image","type":"diger"}`)
	raw, err := os.ReadFile(filepath.Join("testdata", "kitab.pdf"))
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(q, "up.pdf"), raw, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := m.repo.SetJob(ctx, file.ID, "queued", "", "up.pdf", "kitab.pdf"); err != nil {
		t.Fatal(err)
	}
	m.work(ctx, quiet, true)

	const fields = `{"slug":"kitab","title":"Kitab","type":"kitab","authors":["M. Müəllif"],"year":1999,"meta":{},"pdfMediaId":"%s"}`
	with := func(id string) json.RawMessage { return json.RawMessage(strings.Replace(fields, "%s", id, 1)) }
	book := save(domain.KindPublication, domain.RightsOpen, string(with(file.ID)))
	if _, err := pool.Exec(ctx, `UPDATE items SET workflow = 'published' WHERE id = $1`, book.ID); err != nil {
		t.Fatal(err)
	}

	for name, id := range map[string]string{"a picture": picture.ID, "nothing": "yox"} {
		bad := cms.ItemDoc{Kind: domain.KindPublication, Editorial: book.Editorial, Fields: json.RawMessage(strings.Replace(string(with(id)), `"slug":"kitab"`, `"slug":"b"`, 1))}
		if _, err := svc.Save(ctx, boss, bad, true); !errors.As(err, new(cms.ValidationError)) {
			t.Errorf("%s as the PDF: %v", name, err)
		}
	}
	second := cms.ItemDoc{Kind: domain.KindPublication, Editorial: book.Editorial, Fields: json.RawMessage(strings.Replace(string(with(file.ID)), `"slug":"kitab"`, `"slug":"ikinci"`, 1))}
	if _, err := svc.Save(ctx, boss, second, true); !errors.As(err, new(cms.ValidationError)) {
		t.Errorf("one PDF in two publications: %v", err)
	}

	type state struct {
		read, download, cover bool
		public, protected     int
	}
	now := func() state {
		t.Helper()
		m.work(ctx, quiet, true)
		p, err := catalog.Publication(ctx, "kitab")
		if err != nil {
			t.Fatal(err)
		}
		s := state{read: p.PDF != nil, download: p.PDF != nil && p.PDF.Download, cover: p.Picture != nil}
		if _, err := catalog.PublicationPDF(ctx, "kitab", false); (err == nil) != s.read {
			t.Errorf("the page says %v, the file %v", s.read, err)
		}
		for _, k := range st.Keys() {
			if strings.HasSuffix(k, ".pdf") && !strings.HasPrefix(k, names.Masters+"/") {
				t.Errorf("a copy of the text: %s", k)
			}
			if strings.HasPrefix(k, names.Public+"/") {
				s.public++
			}
			if strings.HasPrefix(k, names.Protected+"/") {
				s.protected++
			}
		}
		return s
	}
	rights := func(r domain.Rights) {
		t.Helper()
		doc, err := svc.Get(ctx, boss, domain.KindPublication, book.ID)
		if err != nil {
			t.Fatal(err)
		}
		doc.Editorial.Rights = r
		if _, err := svc.Save(ctx, boss, doc, false); err != nil {
			t.Fatal(err)
		}
		if it, err := m.item(ctx, file.ID); err != nil || it.Rights != r {
			t.Fatalf("the file has %s, the publication %s (%v)", it.Rights, r, err)
		}
	}
	if s := now(); !s.read || !s.download || !s.cover || s.public == 0 || s.protected != 0 {
		t.Errorf("open: %+v", s)
	}
	rights(domain.RightsPortalOnly)
	// No secret for signed addresses here, so the cover has no address.
	if s := now(); !s.read || s.download || s.public != 0 || s.protected == 0 {
		t.Errorf("portal_only: %+v", s)
	}
	for _, r := range []domain.Rights{domain.RightsAbstractOpen, domain.RightsBiblioOnly, domain.RightsUnknown, domain.RightsRestricted, domain.RightsPending} {
		rights(r)
		if s := now(); s != (state{}) {
			t.Errorf("%s: %+v", r, s)
		}
	}

	// Changed past the editor: the worker brings the file in line.
	if _, err := pool.Exec(ctx, `UPDATE items SET rights = 'open' WHERE id = $1`, book.ID); err != nil {
		t.Fatal(err)
	}
	if s := now(); !s.read || !s.cover {
		t.Errorf("opened past the editor: %+v", s)
	}
	if n, err := m.repo.QueueRights(ctx, "", names); err != nil || n != 0 {
		t.Errorf("queued again without a reason: %d %v", n, err)
	}
	var entries int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM audit_log WHERE entity_id = $1 AND diff ? 'rights'`, file.ID).Scan(&entries); err != nil || entries != 8 {
		t.Errorf("%d changes of rights in the journal, want 8 (%v)", entries, err)
	}
}
