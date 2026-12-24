package postgres_test

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
	"github.com/Ganjali717/aze-saz/backend/internal/uploads"
)

func TestUploadsAndScan(t *testing.T) {
	svc, repo := cmsService(t)
	ctx := context.Background()
	var ids []string
	for _, e := range []string{"a@test.az", "b@test.az"} {
		id, err := repo.CreateUser(ctx, e, "$argon2id$x", []byte("x"), cms.RoleSuperAdmin)
		if err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}
	doc, err := svc.DraftFromFile(ctx, cms.Principal{UserID: ids[0], Email: "a@test.az", Role: cms.RoleSuperAdmin}, "saz.mp4", media.TypeVideo)
	if err != nil {
		t.Fatal(err)
	}
	up, now := repo.Uploads(), time.Now().UTC().Truncate(time.Millisecond)
	u := uploads.Upload{UserID: ids[0], Name: "Uzun yazı.mp4", Size: 2 << 30, Modified: 1766500000000, Key: "in/x", S3ID: "s3-id", CreatedAt: now}
	if u.ID, err = up.Insert(ctx, u); err != nil {
		t.Fatal(err)
	}
	got, err := up.Get(ctx, u.ID, ids[0])
	if err != nil || got.Name != u.Name || got.Size != u.Size || got.Modified != u.Modified || got.Key != u.Key || got.S3ID != u.S3ID || got.MediaID != "" || !got.CreatedAt.Equal(now) {
		t.Fatalf("%v %+v", err, got)
	}
	for _, q := range [][2]string{{u.ID, ids[1]}, {"not-a-uuid", ids[0]}} {
		if _, err := up.Get(ctx, q[0], q[1]); !errors.Is(err, uploads.ErrNotFound) {
			t.Errorf("%v: %v", q, err)
		}
	}
	bad := u
	bad.MediaID = "media-none"
	if _, err := up.Insert(ctx, bad); !errors.Is(err, uploads.ErrNotFound) {
		t.Errorf("an unknown item: %v", err)
	}
	if err := up.SetMedia(ctx, u.ID, doc.ID); err != nil {
		t.Fatal(err)
	}
	if l, err := up.List(ctx, ids[0]); err != nil || len(l) != 1 || l[0].MediaID != doc.ID {
		t.Fatalf("%v %+v", err, l)
	}
	if l, _ := up.Stale(ctx, now); len(l) != 0 {
		t.Error("a fresh upload is stale")
	}
	if l, _ := up.Stale(ctx, now.Add(time.Second)); len(l) != 1 {
		t.Error("an old upload is not stale")
	}
	if err := up.Delete(ctx, u.ID); err != nil {
		t.Fatal(err)
	}

	jobs := repo.Media()
	ref := media.RemoteRef("in/x")
	if err := jobs.SetJob(ctx, doc.ID, "queued", "", ref, "saz.mp4"); err != nil {
		t.Fatal(err)
	}
	if w, err := jobs.Waiting(ctx, doc.ID); err != nil || w != ref {
		t.Errorf("waiting %q %v", w, err)
	}
	if err := jobs.SetScan(ctx, doc.ID, media.ScanTooLarge); err != nil {
		t.Fatal(err)
	}
	if err := jobs.SetJob(ctx, doc.ID, "ready", "", "", "saz.mp4"); err != nil {
		t.Fatal(err)
	}
	job, _, err := jobs.JobOf(ctx, doc.ID)
	if w, _ := jobs.Waiting(ctx, doc.ID); err != nil || job.Scan != media.ScanTooLarge || w != "" {
		t.Errorf("%v %+v, waiting %q", err, job, w)
	}
	// A lost upload is seen in the list, not only in the item.
	if err := jobs.SetJob(ctx, doc.ID, "failed", "the uploaded file is gone", "", "saz.mp4"); err != nil {
		t.Fatal(err)
	}
	page, err := svc.List(ctx, cms.Principal{Role: cms.RoleSuperAdmin}, cms.ListParams{Kind: domain.KindMedia})
	if err != nil || len(page.Items) == 0 || !slices.ContainsFunc(page.Items, func(x cms.ItemSummary) bool {
		return x.ID == doc.ID && x.Detail.FileError == "the uploaded file is gone"
	}) {
		t.Errorf("list: %v %+v", err, page.Items)
	}
	// A deleted item takes its upload with it.
	if err := repo.Delete(ctx, domain.KindMedia, doc.ID); err != nil {
		t.Fatal(err)
	}
}
