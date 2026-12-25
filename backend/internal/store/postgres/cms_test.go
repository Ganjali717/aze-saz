package postgres_test

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/cms/cmstest"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
	"github.com/Ganjali717/aze-saz/backend/internal/store/storetest"
)

func cmsService(t *testing.T) (*cms.Service, *postgres.CMS) {
	t.Helper()
	pool := fresh(t, storetest.Fixture())
	keys, err := auth.ParseKeys(strings.Repeat("7c", 32))
	if err != nil {
		t.Fatal(err)
	}
	repo := postgres.NewCMS(pool)
	return cms.NewService(repo, repo, repo, keys, slog.New(slog.NewTextHandler(io.Discard, nil))), repo
}

// The whole editor path on PostgreSQL: create, sign in, edit, publish, audit.
func TestCMSOnPostgres(t *testing.T) {
	svc, repo := cmsService(t)
	ctx := context.Background()
	pw, _ := auth.NewToken()
	secret, err := cmstest.WithTOTP(ctx, svc, repo, "admin@test.az", pw, cms.RoleSuperAdmin)
	if err != nil {
		t.Fatal(err)
	}
	if err := svc.CreateUser(ctx, nil, "ADMIN@test.az", pw, cms.RoleSuperAdmin); err == nil {
		t.Fatal("duplicate e-mail (case-insensitive) accepted")
	}
	now := time.Now()
	svc.SetClock(func() time.Time { return now })
	if _, err := svc.Login(ctx, "admin@test.az", pw, "000000", "192.0.2.1"); err == nil {
		t.Fatal("wrong code accepted")
	}
	res, err := svc.Login(ctx, "admin@test.az", pw, auth.TOTPCode(secret, now), "192.0.2.1")
	if err != nil {
		t.Fatal(err)
	}
	p, err := svc.Authenticate(ctx, res.Token, "192.0.2.1")
	if err != nil || p.Role != cms.RoleSuperAdmin {
		t.Fatalf("authenticate: %v %+v", err, p)
	}

	page, err := svc.List(ctx, p, cms.ListParams{Kind: domain.KindAshiq})
	if err != nil || len(page.Items) == 0 {
		t.Fatalf("list: %v %d", err, len(page.Items))
	}
	doc, err := svc.Get(ctx, p, page.Items[0].Kind, page.Items[0].ID)
	if err != nil {
		t.Fatal(err)
	}
	var fields map[string]any
	_ = json.Unmarshal(doc.Fields, &fields)
	fields["bio"] = "Yeni bioqrafiya mətni."
	doc.Fields, _ = json.Marshal(fields)
	note := "Mənbə yoxlanılmalıdır"
	doc.Editorial.EditorNote = &note
	saved, err := svc.Save(ctx, p, doc, false)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(saved.Fields), "Yeni bioqrafiya") || saved.Editorial.EditorNote == nil {
		t.Fatalf("save did not persist: %s", saved.Fields)
	}

	// A new item starts as a draft and walks the workflow to published.
	fields = map[string]any{"slug": "yeni-asiq", "displayName": "Aşıq Yeni", "name": "Yeni", "letter": "Y", "role": "ifaci",
		"period": "XX əsr", "glyph": "Y", "altNames": []string{}, "genres": []string{}}
	raw, _ := json.Marshal(fields)
	created, err := svc.Save(ctx, p, cms.ItemDoc{Kind: domain.KindAshiq, Fields: raw,
		Editorial: cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, SourceIDs: []string{"src-test"}}}, true)
	if err != nil {
		t.Fatal(err)
	}
	if created.Workflow != domain.WfDraft || created.ID != "ashiq-yeni-asiq" {
		t.Fatalf("created %s %s", created.ID, created.Workflow)
	}
	for _, to := range []domain.Workflow{domain.WfInEdit, domain.WfInReview, domain.WfApproved, domain.WfPublished} {
		if _, err := svc.Transition(ctx, p, domain.KindAshiq, created.ID, to); err != nil {
			t.Fatalf("→ %s: %v", to, err)
		}
	}
	pub, err := postgres.New(repo.Pool()).Ashiqs().BySlug(ctx, "yeni-asiq", store.PublicOnly)
	if err != nil || pub.DisplayName != "Aşıq Yeni" {
		t.Fatalf("published item not public: %v", err)
	}
	if _, err := svc.Save(ctx, p, cms.ItemDoc{Kind: domain.KindAshiq, Fields: raw,
		Editorial: cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen}}, true); err == nil {
		t.Fatal("taken slug accepted")
	}

	journal, err := svc.AuditLog(ctx, p, cms.AuditFilter{Kind: "", ID: ""}, first)
	if err != nil {
		t.Fatal(err)
	}
	actions := map[string]bool{}
	for _, e := range journal.Items {
		actions[e.Action] = true
	}
	for _, a := range []string{"user_created", "login", "login_failed", "item_updated", "item_created", "workflow"} {
		if !actions[a] {
			t.Errorf("audit lacks %s", a)
		}
	}
	if _, err := svc.Submit(ctx, cms.Submission{Form: cms.FormContact, Name: "A", Email: "a@b.az", Message: "m", Consent: true}); err != nil {
		t.Fatal(err)
	}
	inbox, err := svc.Submissions(ctx, p, "", "yeni", first)
	subs := inbox.Items
	if err != nil || len(subs) != 1 {
		t.Fatalf("inbox: %v %d", err, len(subs))
	}
	if err := svc.SetSubmissionStatus(ctx, p, subs[0].ID, "qebul"); err != nil {
		t.Fatal(err)
	}
}

// The application role may append to the audit log, never change it.
func TestAuditLogIsAppendOnly(t *testing.T) {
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
	repo := postgres.NewCMS(pool)
	if err := repo.Audit(ctx, cms.AuditEntry{ActorEmail: "test", Action: "probe"}); err != nil {
		t.Fatal(err)
	}
	for _, q := range []string{`UPDATE audit_log SET action = 'x'`, `DELETE FROM audit_log`, `TRUNCATE audit_log`} {
		if _, err := pool.Exec(ctx, q); err == nil || !strings.Contains(err.Error(), "SQLSTATE 42501") {
			t.Errorf("%s: want permission denied, got %v", q, err)
		}
	}
}
