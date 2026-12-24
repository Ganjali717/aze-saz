package postgres_test

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// The media library: folders, moving, and every place an item is used in.
func TestLibrary(t *testing.T) {
	svc, repo := cmsService(t)
	svc.SetLibrary(repo)
	ctx := context.Background()
	id, err := repo.CreateUser(ctx, "lib@test.az", "$argon2id$x", []byte("x"), cms.RoleSuperAdmin)
	if err != nil {
		t.Fatal(err)
	}
	p := cms.Principal{UserID: id, Email: "lib@test.az", Role: cms.RoleSuperAdmin}
	ed := cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, SourceIDs: []string{}}
	save := func(kind domain.Kind, fields string) cms.ItemDoc {
		t.Helper()
		d, err := svc.Save(ctx, p, cms.ItemDoc{Kind: kind, Editorial: ed, Fields: []byte(fields)}, true)
		if err != nil {
			t.Fatal(err)
		}
		return d
	}
	pic := save(domain.KindMedia, `{"slug":"lib-foto","title":"Göyçə fotosu","kind":"image","type":"diger"}`)
	save(domain.KindMedia, `{"slug":"lib-fotox","title":"Başqa","kind":"image","type":"diger"}`)
	list := func(q cms.LibraryQuery) cms.LibraryPage {
		t.Helper()
		l, err := svc.ListLibrary(ctx, p, q, first)
		if err != nil {
			t.Fatal(err)
		}
		return l
	}
	if l := list(cms.LibraryQuery{Text: "goyce foto"}); len(l.Items) != 1 || l.Items[0].ID != pic.ID || l.Kinds[domain.MediaImage] < 2 {
		t.Fatalf("%+v", l)
	}
	f, err := svc.AddFolder(ctx, p, "  Tarixi   fotolar ")
	if err != nil || f.Name != "Tarixi fotolar" {
		t.Fatalf("%v %+v", err, f)
	}
	if _, err := svc.AddFolder(ctx, p, "Tarixi fotolar"); !errors.Is(err, cms.ErrConflict) {
		t.Errorf("the same name: %v", err)
	}
	if err := svc.MoveToFolder(ctx, p, []string{pic.ID, "none"}, nil, &f.ID); err != nil {
		t.Fatal(err)
	}
	if l := list(cms.LibraryQuery{Folder: f.ID}); len(l.Items) != 1 || l.Folders[0].Count != 1 {
		t.Errorf("%+v", l)
	}
	other := "00000000-0000-4000-8000-000000000001"
	if err := svc.MoveToFolder(ctx, p, []string{pic.ID}, nil, &other); !errors.Is(err, cms.ErrNotFound) {
		t.Errorf("no such folder: %v", err)
	}
	if err := svc.DeleteFolder(ctx, p, f.ID); err != nil {
		t.Fatal(err)
	}
	if l := list(cms.LibraryQuery{Text: "goyce foto"}); len(l.Items) != 1 || l.Items[0].FolderID != nil {
		t.Errorf("the file went with its folder: %+v", l.Items)
	}

	save(domain.KindNews, `{"slug":"lib-news","title":"Xəbər","category":"diger","lead":"","image":{"mediaId":"media-lib-foto"},
		"rich":{"body":{"type":"doc","content":[{"type":"media","attrs":{"id":"media-lib-foto","size":"normal","caption":""}}]}}}`)
	ashiq := save(domain.KindAshiq, `{"slug":"lib-a","displayName":"Aşıq L","role":"ustad"}`)
	if _, err := svc.SetRelations(ctx, p, ashiq.Kind, ashiq.ID, []domain.Relation{{Type: domain.RelParticipant, To: domain.Ref{Kind: pic.Kind, ID: pic.ID}}}); err != nil {
		t.Fatal(err)
	}
	got, err := svc.MediaUsage(ctx, p, pic.ID)
	b, _ := json.Marshal(got)
	if err != nil || len(got) != 3 || got[0].Title != "Aşıq L" || got[0].How != "relation" || got[1].How != "image" || got[2].How != "text" {
		t.Errorf("%v %s", err, b)
	}
	if got, _ := svc.MediaUsage(ctx, p, "media-lib-fotox"); len(got) != 0 {
		t.Errorf("another item with a similar id: %+v", got)
	}
}
