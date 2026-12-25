package main

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
)

// QA #220: the import container of staging does not know the media host,
// and every deploy put the Commons addresses back over our copies.
func TestImportKeepsOurCopyOfAPicture(t *testing.T) {
	pool := testDB(t)
	ctx := context.Background()
	pic := func(id, url string) domain.Image {
		return domain.Image{ID: id, Slug: id, Title: id, SortKey: id, File: id + ".jpg", URL: url, Licenses: []string{"CC0"},
			Editorial: domain.Editorial{Workflow: domain.WfDraft, SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, UpdatedAt: time.Now().UTC()}}
	}
	const commons = "https://upload.wikimedia.org/wikipedia/commons/a/ab/x.jpg"
	ours := "https://cdn-staging.example/" + researchImageKey(commons)
	if _, err := postgres.Import(ctx, pool, store.Dataset{Images: []domain.Image{pic("image-copied", ours), pic("image-new", commons)}}); err != nil {
		t.Fatal(err)
	}
	d := store.Dataset{Images: []domain.Image{pic("image-copied", commons), pic("image-new", commons)}}
	if err := keepMirroredImages(ctx, pool, &d); err != nil {
		t.Fatal(err)
	}
	if d.Images[0].URL != ours || d.Images[1].URL != commons {
		t.Fatalf("%q %q", d.Images[0].URL, d.Images[1].URL)
	}
	if todo := unmirrored(d.Images); len(todo) != 1 || todo[0].ID != "image-new" {
		t.Fatalf("to copy: %+v", todo)
	}
	d.Images[1].Workflow = domain.WfArchived
	if todo := unmirrored(d.Images); len(todo) != 0 {
		t.Fatalf("a hidden picture is asked for again: %+v", todo)
	}
}

// The worker process starts every ten seconds; Wikimedia is asked again
// only after hours.
func TestMirrorIsNotTriedAllTheTime(t *testing.T) {
	stamp, now := filepath.Join(t.TempDir(), "tried"), time.Now()
	for i, c := range []struct {
		at   time.Time
		want bool
	}{{now, true}, {now.Add(10 * time.Second), false}, {now.Add(mirrorEvery - time.Minute), false}, {now.Add(mirrorEvery + time.Minute), true}, {now.Add(mirrorEvery + 2*time.Minute), false}} {
		if got := mirrorDue(stamp, c.at); got != c.want {
			t.Errorf("%d: %v", i, got)
		}
	}
	if mirrorDue(filepath.Join(t.TempDir(), "no", "folder"), now) {
		t.Error("without a note it would try all the time")
	}
}
