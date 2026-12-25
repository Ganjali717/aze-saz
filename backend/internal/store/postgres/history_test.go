package postgres_test

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/cms/cmstest"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// Versions and trash on PostgreSQL: every change is a version, delete keeps
// the item with its relations, restore brings both back, purge removes the
// item and its versions for good.
func TestHistoryOnPostgres(t *testing.T) {
	svc, repo := cmsService(t)
	svc.SetHistory(repo)
	ctx := context.Background()
	pw, _ := auth.NewToken()
	secret, err := cmstest.WithTOTP(ctx, svc, repo, "hist@test.az", pw, cms.RoleSuperAdmin)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	svc.SetClock(func() time.Time { now = now.Add(time.Second); return now })
	res, err := svc.Login(ctx, "hist@test.az", pw, auth.TOTPCode(secret, now), "192.0.2.9")
	if err != nil {
		t.Fatal(err)
	}
	p, err := svc.Authenticate(ctx, res.Token, "192.0.2.9")
	if err != nil {
		t.Fatal(err)
	}

	mk := func(slug string) cms.ItemDoc {
		d, err := svc.Save(ctx, p, cms.ItemDoc{Kind: domain.KindAshiq,
			Editorial: cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen},
			Fields:    json.RawMessage(`{"slug":"` + slug + `","displayName":"Ad ` + slug + `","role":"ustad"}`)}, true)
		if err != nil {
			t.Fatal(err)
		}
		return d
	}
	x, y := mk("hist-x"), mk("hist-y")
	x.Fields = json.RawMessage(`{"slug":"hist-x","displayName":"Yeni ad","role":"ustad"}`)
	if x, err = svc.Save(ctx, p, x, false); err != nil {
		t.Fatal(err)
	}
	rels := []domain.Relation{{ID: "rel-hist", Type: domain.RelTeacherOf, Status: domain.SrcChecking,
		From: domain.Ref{Kind: y.Kind, ID: y.ID}, To: domain.Ref{Kind: x.Kind, ID: x.ID}}}
	if _, err := svc.SetRelations(ctx, p, y.Kind, y.ID, rels); err != nil {
		t.Fatal(err)
	}
	vs, err := svc.Versions(ctx, p, x.Kind, x.ID)
	if err != nil || len(vs) != 2 || vs[0].N != 2 {
		t.Fatalf("versions: %+v %v", vs, err)
	}
	vd, err := svc.Version(ctx, p, x.Kind, x.ID, 1)
	if err != nil || vd.Diff["displayName"] == nil {
		t.Fatalf("version 1: %+v %v", vd, err)
	}
	if _, err := svc.RestoreVersion(ctx, p, x.Kind, x.ID, 1); err != nil {
		t.Fatal(err)
	}

	if err := svc.Delete(ctx, p, x.Kind, x.ID); err != nil {
		t.Fatal(err)
	}
	trash, err := svc.Trash(ctx, p, first)
	list := trash.Items
	if err != nil || len(list) != 1 || list[0].Title != "Ad hist-x" {
		t.Fatalf("trash: %+v %v", list, err)
	}
	back, err := svc.RestoreTrash(ctx, p, x.Kind, x.ID)
	if err != nil {
		t.Fatal(err)
	}
	if back.Workflow != domain.WfDraft || len(back.Relations) != 1 || back.Relations[0].ID != "rel-hist" {
		t.Fatalf("restored: %s %+v", back.Workflow, back.Relations)
	}

	if err := svc.Delete(ctx, p, x.Kind, x.ID); err != nil {
		t.Fatal(err)
	}
	if err := svc.PurgeTrash(ctx, p, x.Kind, x.ID); err != nil {
		t.Fatal(err)
	}
	if vs, _ := svc.Versions(ctx, p, x.Kind, x.ID); len(vs) != 0 {
		t.Fatalf("versions after purge: %+v", vs)
	}
	if _, err := svc.RestoreTrash(ctx, p, x.Kind, x.ID); !errors.Is(err, cms.ErrNotFound) {
		t.Fatalf("purged item: %v", err)
	}
}
