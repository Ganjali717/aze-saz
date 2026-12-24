package postgres_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// The journal by person, group and day; the trash for thirty days; featured
// items that are gone; pages that describe themselves.
func TestJournalAndTrash(t *testing.T) {
	svc, repo := cmsService(t)
	svc.SetHistory(repo)
	svc.SetSettingsStore(repo)
	svc.SetSEOStore(repo)
	now := time.Now()
	svc.SetClock(func() time.Time { return now })
	ctx := context.Background()
	uid, err := repo.CreateUser(ctx, "boss@test.az", "$argon2id$x", []byte("x"), cms.RoleSuperAdmin)
	if err != nil {
		t.Fatal(err)
	}
	boss := cms.Principal{UserID: uid, Email: "boss@test.az", Role: cms.RoleSuperAdmin}
	doc, err := svc.Save(ctx, boss, cms.ItemDoc{Kind: domain.KindNews, Editorial: cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, SourceIDs: []string{}},
		Fields: []byte(`{"slug":"j-n","title":"Xəbər","category":"","lead":"","body":""}`)}, true)
	if err != nil {
		t.Fatal(err)
	}
	if err := svc.Audit(ctx, cms.Principal{Email: "other@test.az", UserID: uid}, "sitemap_rebuilt", nil); err != nil {
		t.Fatal(err)
	}
	past, future := now.Add(-time.Hour), now.Add(time.Hour)
	for name, c := range map[string]struct {
		f    cms.AuditFilter
		want int
	}{
		"all":      {cms.AuditFilter{}, 2},
		"a person": {cms.AuditFilter{Actor: "boss@test.az"}, 1},
		"a group":  {cms.AuditFilter{Group: "site"}, 1},
		"text":     {cms.AuditFilter{Group: "text", Since: &past}, 1},
		"later":    {cms.AuditFilter{Since: &future}, 0},
	} {
		if list, err := svc.AuditLog(ctx, boss, c.f, first); err != nil || len(list.Items) != c.want || list.Total != c.want {
			t.Errorf("%s: %v, %d entries, want %d", name, err, list.Total, c.want)
		}
	}
	if _, err := svc.AuditLog(ctx, boss, cms.AuditFilter{Group: "%"}, first); !errors.As(err, new(cms.ValidationError)) {
		t.Errorf("a pattern from outside: %v", err)
	}

	if err := svc.Delete(ctx, boss, domain.KindNews, doc.ID); err != nil {
		t.Fatal(err)
	}
	now = now.Add(cms.TrashTTL - time.Minute)
	if n, err := svc.CleanupTrash(ctx); err != nil || n != 0 {
		t.Fatalf("too early: %d %v", n, err)
	}
	now = now.Add(2 * time.Minute)
	if n, err := svc.CleanupTrash(ctx); err != nil || n != 1 {
		t.Fatalf("after thirty days: %d %v", n, err)
	}
	if _, err := svc.RestoreTrash(ctx, boss, domain.KindNews, doc.ID); !errors.Is(err, cms.ErrNotFound) {
		t.Errorf("still there: %v", err)
	}
	if v, err := repo.Versions(ctx, domain.KindNews, doc.ID); err != nil || len(v) != 0 {
		t.Errorf("versions stay behind: %d %v", len(v), err)
	}

	if err := repo.SetFeatured(ctx, domain.Featured{AshiqIDs: []string{"yox"}, HavaIDs: []string{}, HavaOfWeek: &domain.HavaOfWeek{HavaID: "yox"}}); err == nil {
		if f, err := svc.Featured(ctx, boss); err != nil || len(f.AshiqIDs) != 0 || f.HavaOfWeek != nil {
			t.Errorf("a missing item is offered: %v %+v", err, f)
		}
	}
	if _, err := svc.AutoDescribed(ctx); err != nil {
		t.Errorf("%v", err)
	}
}
