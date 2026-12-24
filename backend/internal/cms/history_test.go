package cms_test

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/cms/cmstest"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

func histEnv(t *testing.T) (*cms.Service, *cmstest.Repo) {
	t.Helper()
	repo := cmstest.New()
	keys, err := auth.ParseKeys(strings.Repeat("5a", 32))
	if err != nil {
		t.Fatal(err)
	}
	svc := cms.NewService(repo, repo, repo, keys, slog.New(slog.NewTextHandler(io.Discard, nil)))
	now := time.Date(2026, 12, 22, 10, 0, 0, 0, time.UTC)
	svc.SetClock(func() time.Time { now = now.Add(time.Second); return now })
	svc.SetHistory(repo)
	return svc, repo
}

var (
	admin   = cms.Principal{UserID: "u1", Email: "admin@test.az", Role: cms.RoleSuperAdmin}
	science = cms.Principal{UserID: "u2", Email: "sci@test.az", Role: cms.RoleScienceEditor}
	content = cms.Principal{UserID: "u3", Email: "content@test.az", Role: cms.RoleContentEditor}
)

func ashiq(slug, name string) cms.ItemDoc {
	return cms.ItemDoc{Kind: domain.KindAshiq,
		Editorial: cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen},
		Fields:    json.RawMessage(`{"slug":"` + slug + `","displayName":"` + name + `"}`)}
}

func field(t *testing.T, d cms.ItemDoc, k string) any {
	t.Helper()
	var m map[string]any
	if err := json.Unmarshal(d.Fields, &m); err != nil {
		t.Fatal(err)
	}
	return m[k]
}

// Every change is a version; an older one can be compared and restored
// without touching workflow or relations.
func TestVersionsDiffRestore(t *testing.T) {
	ctx := context.Background()
	svc, _ := histEnv(t)
	doc, err := svc.Save(ctx, content, ashiq("a", "Bir"), true)
	if err != nil {
		t.Fatal(err)
	}
	doc.Fields = json.RawMessage(`{"slug":"a","displayName":"İki"}`)
	if doc, err = svc.Save(ctx, content, doc, false); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Transition(ctx, content, doc.Kind, doc.ID, domain.WfInEdit); err != nil {
		t.Fatal(err)
	}
	vs, err := svc.Versions(ctx, content, doc.Kind, doc.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(vs) != 3 || vs[0].N != 3 || vs[2].Action != "item_created" || vs[1].Action != "item_updated" ||
		vs[0].Action != "workflow:in_edit" || vs[1].ActorEmail != content.Email || vs[0].Doc != nil {
		t.Fatalf("versions: %+v", vs)
	}
	vd, err := svc.Version(ctx, content, doc.Kind, doc.ID, 1)
	if err != nil {
		t.Fatal(err)
	}
	if field(t, *vd.Version.Doc, "displayName") != "Bir" || vd.Diff["displayName"] == nil {
		t.Fatalf("version 1: %+v diff %v", vd.Version.Doc, vd.Diff)
	}
	restored, err := svc.RestoreVersion(ctx, content, doc.Kind, doc.ID, 1)
	if err != nil {
		t.Fatal(err)
	}
	if field(t, restored, "displayName") != "Bir" || restored.Workflow != domain.WfInEdit {
		t.Fatalf("restore: %s %s", restored.Fields, restored.Workflow)
	}
	if vs, _ = svc.Versions(ctx, content, doc.Kind, doc.ID); vs[0].Action != "version_restored:1" {
		t.Fatalf("restore not versioned: %+v", vs[0])
	}
	if _, err := svc.Version(ctx, content, doc.Kind, doc.ID, 99); !errors.Is(err, cms.ErrNotFound) {
		t.Fatalf("missing version: %v", err)
	}
}

// An item that existed before history was kept gets a baseline first, so
// its first edit can be undone.
func TestVersionBaseline(t *testing.T) {
	ctx := context.Background()
	svc, repo := histEnv(t)
	old := ashiq("b", "Köhnə")
	old.ID, old.Workflow = "ashiq-b", domain.WfDraft
	repo.PutItem(old)
	old.Fields = json.RawMessage(`{"slug":"b","displayName":"Yeni"}`)
	if _, err := svc.Save(ctx, content, old, false); err != nil {
		t.Fatal(err)
	}
	vs, _ := svc.Versions(ctx, content, old.Kind, old.ID)
	if len(vs) != 2 || vs[1].Action != "baseline" {
		t.Fatalf("versions: %+v", vs)
	}
	if v, _ := svc.Version(ctx, content, old.Kind, old.ID, 1); field(t, *v.Version.Doc, "displayName") != "Köhnə" {
		t.Fatal("baseline is not the old state")
	}
}

// Delete moves to the trash; restore brings back the item as a draft with
// incoming and outgoing relations whose other end still exists; only a
// super admin removes it for good, and then its versions go too.
func TestTrash(t *testing.T) {
	ctx := context.Background()
	svc, repo := histEnv(t)
	mk := func(slug string) cms.ItemDoc {
		d, err := svc.Save(ctx, content, ashiq(slug, strings.ToUpper(slug)), true)
		if err != nil {
			t.Fatal(err)
		}
		return d
	}
	x, teacher, student, gone := mk("x"), mk("t"), mk("s"), mk("g")
	ref := func(d cms.ItemDoc) domain.Ref { return domain.Ref{Kind: d.Kind, ID: d.ID} }
	rel := func(id string, from, to cms.ItemDoc) domain.Relation {
		return domain.Relation{ID: id, Type: domain.RelTeacherOf, From: ref(from), To: ref(to), Status: domain.SrcChecking}
	}
	if _, err := svc.SetRelations(ctx, content, x.Kind, x.ID, []domain.Relation{rel("r1", x, student), rel("r2", x, gone)}); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.SetRelations(ctx, content, teacher.Kind, teacher.ID, []domain.Relation{rel("r3", teacher, x)}); err != nil {
		t.Fatal(err)
	}

	if err := svc.Delete(ctx, content, x.Kind, x.ID); !errors.Is(err, cms.ErrForbidden) {
		t.Fatalf("content editor deleted: %v", err)
	}
	if err := svc.Delete(ctx, science, x.Kind, x.ID); err != nil {
		t.Fatal(err)
	}
	if err := svc.Delete(ctx, science, gone.Kind, gone.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.Get(ctx, x.Kind, x.ID); !errors.Is(err, cms.ErrNotFound) {
		t.Fatal("item still there")
	}
	trash, err := svc.Trash(ctx, science, first)
	list := trash.Items
	if err != nil || len(list) != 2 || list[0].ID != gone.ID || list[1].Title != "X" || list[1].ActorEmail != science.Email || list[0].Doc != nil {
		t.Fatalf("trash: %+v %v", list, err)
	}
	if _, err := svc.Trash(ctx, content, first); !errors.Is(err, cms.ErrForbidden) {
		t.Fatalf("content editor sees trash: %v", err)
	}

	back, err := svc.RestoreTrash(ctx, science, x.Kind, x.ID)
	if err != nil {
		t.Fatal(err)
	}
	if back.Workflow != domain.WfDraft || field(t, back, "displayName") != "X" {
		t.Fatalf("restored: %+v", back)
	}
	ids := map[string]bool{}
	for _, r := range back.Relations {
		ids[r.ID] = true
	}
	if !ids["r1"] || !ids["r3"] || ids["r2"] || len(back.Relations) != 2 {
		t.Fatalf("relations after restore: %+v", back.Relations)
	}
	if trash, _ = svc.Trash(ctx, science, first); len(trash.Items) != 1 {
		t.Fatalf("restored item still in trash: %+v", list)
	}
	if a := repo.Actions(); a[len(a)-1] != "item_restored" {
		t.Fatalf("restore not audited: %v", a)
	}

	// Restoring onto an id that exists again is refused.
	if err := svc.Delete(ctx, science, x.Kind, x.ID); err != nil {
		t.Fatal(err)
	}
	mk("x")
	var ve cms.ValidationError
	if _, err := svc.RestoreTrash(ctx, science, x.Kind, x.ID); !errors.As(err, &ve) {
		t.Fatalf("restore over a new item: %v", err)
	}

	// Hard delete: super admin only; versions go with it.
	if err := svc.PurgeTrash(ctx, science, gone.Kind, gone.ID); !errors.Is(err, cms.ErrForbidden) {
		t.Fatalf("science editor purged: %v", err)
	}
	if err := svc.PurgeTrash(ctx, admin, gone.Kind, gone.ID); err != nil {
		t.Fatal(err)
	}
	if vs, _ := svc.Versions(ctx, admin, gone.Kind, gone.ID); len(vs) != 0 {
		t.Fatalf("versions kept after purge: %+v", vs)
	}
	if _, err := svc.RestoreTrash(ctx, admin, gone.Kind, gone.ID); !errors.Is(err, cms.ErrNotFound) {
		t.Fatalf("purged item restorable: %v", err)
	}
}

// A published item is not deleted: it must be archived first.
func TestTrashNeedsDraftOrArchived(t *testing.T) {
	ctx := context.Background()
	svc, repo := histEnv(t)
	d := ashiq("p", "P")
	d.ID, d.Workflow = "ashiq-p", domain.WfPublished
	repo.PutItem(d)
	var ve cms.ValidationError
	if err := svc.Delete(ctx, admin, d.Kind, d.ID); !errors.As(err, &ve) {
		t.Fatalf("published item deleted: %v", err)
	}
}
