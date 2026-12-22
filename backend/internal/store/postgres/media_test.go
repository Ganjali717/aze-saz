package postgres_test

import (
	"context"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
	"github.com/Ganjali717/aze-saz/backend/internal/store/storetest"
)

// Media jobs queue and file sets (M3.5) on PostgreSQL.
func TestMediaJobsAndFiles(t *testing.T) {
	pool := fresh(t, storetest.Fixture())
	ctx := context.Background()
	lic := "CC BY 4.0"
	m := domain.MediaAsset{Editorial: domain.Editorial{Workflow: domain.WfDraft, SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, UpdatedAt: time.Now().UTC()},
		ID: "media-q", Slug: "media-q", Title: "Q", Type: "diger", Kind: domain.MediaAudio, License: &lic}
	if _, err := postgres.Import(ctx, pool, store.Dataset{Media: []domain.MediaAsset{m}}); err != nil {
		t.Fatal(err)
	}
	got, err := postgres.New(pool).Media().ByIDs(ctx, []string{"media-q"}, store.AllStates)
	if err != nil || len(got) != 1 || got[0].License == nil || *got[0].License != lic {
		t.Fatalf("licence not stored: %v %+v", err, got)
	}
	repo := postgres.NewCMS(pool).Media()
	if _, _, _, ok, err := repo.Claim(ctx); err != nil || ok {
		t.Fatalf("empty queue: %v %v", ok, err)
	}
	if err := repo.SetJob(ctx, "media-q", "queued", "", "up-1", "a.wav"); err != nil {
		t.Fatal(err)
	}
	id, q, orig, ok, err := repo.Claim(ctx)
	if err != nil || !ok || id != "media-q" || q != "up-1" || orig != "a.wav" {
		t.Fatalf("claim: %s %s %s %v %v", id, q, orig, ok, err)
	}
	if _, _, _, ok, _ := repo.Claim(ctx); ok {
		t.Fatal("claimed twice")
	}
	files := []domain.MediaFile{
		{Role: "original", Bucket: "goyce-masters", Key: "m/x/original.wav", Mime: "audio/wav", Bytes: 10},
		{Role: "audio", Bucket: "goyce-public", Key: "m/x/audio.m4a", Mime: "audio/mp4", Bytes: 5, DurationSec: 3, Peaks: []float64{0.5, 1}},
	}
	if err := repo.ReplaceFiles(ctx, "media-q", files); err != nil {
		t.Fatal(err)
	}
	if err := repo.ReplaceFiles(ctx, "media-q", files); err != nil {
		t.Fatal("replace is not idempotent:", err)
	}
	stored, err := repo.Files(ctx, []string{"media-q"})
	var peaks int
	for _, f := range stored["media-q"] {
		if f.Role == "audio" {
			peaks = len(f.Peaks)
		}
	}
	if err != nil || len(stored["media-q"]) != 2 || peaks != 2 {
		t.Fatalf("files: %v %+v", err, stored)
	}
	bad := []domain.MediaFile{{Role: "audio", Bucket: "goyce-public", Key: "../etc/passwd", Mime: "x"}}
	if err := repo.ReplaceFiles(ctx, "media-q", bad); err == nil {
		t.Fatal("unsafe object key accepted")
	}
	if err := repo.SetJob(ctx, "media-q", "ready", "", "", ""); err != nil {
		t.Fatal(err)
	}
	job, ok, err := repo.JobOf(ctx, "media-q")
	if err != nil || !ok || job.Status != "ready" || job.OriginalName != "a.wav" {
		t.Fatalf("job: %+v %v %v", job, ok, err)
	}
}

// TestMediaYouTubeStored: the YouTube reference survives the database (it
// was dropped on save before migration 00010) and finds its item.
func TestMediaYouTubeStored(t *testing.T) {
	pool := fresh(t, storetest.Fixture())
	ctx := context.Background()
	lic := "YouTube"
	m := domain.MediaAsset{Editorial: domain.Editorial{Workflow: domain.WfDraft, SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, UpdatedAt: time.Now().UTC()},
		ID: "media-yt", Slug: "media-yt", Title: "YT", Type: "diger", Kind: domain.MediaVideo, License: &lic,
		YouTube: &domain.YouTubeRef{ID: "559pKmJs27c", Start: 12, Title: "T", Channel: "C"}}
	if _, err := postgres.Import(ctx, pool, store.Dataset{Media: []domain.MediaAsset{m}}); err != nil {
		t.Fatal(err)
	}
	got, err := postgres.New(pool).Media().ByIDs(ctx, []string{"media-yt"}, store.AllStates)
	if err != nil || len(got) != 1 || got[0].YouTube == nil || *got[0].YouTube != *m.YouTube {
		t.Fatalf("youtube not stored: %v %+v", err, got)
	}
	ids, err := postgres.MediaByYouTube(ctx, pool, []string{"559pKmJs27c", "zzzzzzzzzzz"})
	if err != nil || len(ids) != 1 || ids["559pKmJs27c"] != "media-yt" {
		t.Fatalf("by youtube: %v %v", ids, err)
	}
	// Saved again without a video, the reference goes away.
	m.YouTube = nil
	if _, err := postgres.Import(ctx, pool, store.Dataset{Media: []domain.MediaAsset{m}}); err != nil {
		t.Fatal(err)
	}
	if got, _ := postgres.New(pool).Media().ByIDs(ctx, []string{"media-yt"}, store.AllStates); len(got) != 1 || got[0].YouTube != nil {
		t.Fatalf("youtube kept: %+v", got)
	}
}
