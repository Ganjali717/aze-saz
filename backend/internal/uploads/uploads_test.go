package uploads_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/storage"
	"github.com/Ganjali717/aze-saz/backend/internal/uploads"
	"github.com/Ganjali717/aze-saz/backend/internal/uploads/uploadstest"
)

func TestPartPlan(t *testing.T) {
	const part = uploads.PartSize
	for _, tc := range []struct {
		size  int64
		parts int
		last  int64
	}{
		{1, 1, 1}, {part - 1, 1, part - 1}, {part, 1, part}, {part + 1, 2, 1}, {2 * part, 2, part}, {uploads.MaxSize, 41, uploads.MaxSize - 40*part},
	} {
		if n := uploads.Parts(tc.size); n != tc.parts || uploads.PartLen(tc.size, n) != tc.last {
			t.Errorf("%d bytes: %d parts, last %d", tc.size, n, uploads.PartLen(tc.size, n))
		}
		var sum int64
		for n := 1; n <= tc.parts; n++ {
			sum += uploads.PartLen(tc.size, n)
		}
		if sum != tc.size || uploads.PartLen(tc.size, 0) != 0 || uploads.PartLen(tc.size, tc.parts+1) != 0 {
			t.Errorf("%d bytes: the parts have %d", tc.size, sum)
		}
	}
	// Cloudflare is not on the way, S3 is: every part but the last ≥ 5 MB,
	// and at most 10 000 parts.
	if part < 5<<20 || uploads.Parts(uploads.MaxSize) > 10000 {
		t.Error("S3 refuses this plan")
	}
}

func service() (*uploads.Service, *storage.Fake, *uploadstest.Repo, *time.Time) {
	st, repo, now := storage.NewFake(), &uploadstest.Repo{}, time.Now()
	return &uploads.Service{Store: st, Bucket: "q", Repo: repo, Now: func() time.Time { return now }}, st, repo, &now
}

func TestJoinChecksTheStore(t *testing.T) {
	ctx := context.Background()
	s, st, _, _ := service()
	u, err := s.Start(ctx, uploads.Upload{UserID: "a", Name: "a.mp3", Size: uploads.PartSize + 3})
	if err != nil {
		t.Fatal(err)
	}
	first := append([]byte("ID3"), make([]byte, uploads.PartSize-3)...)
	st.PutPart("q", u.Key, u.S3ID, 1, first)
	if _, err := s.Join(ctx, u); !errors.Is(err, uploads.ErrIncomplete) {
		t.Fatalf("a missing part: %v", err)
	}
	st.PutPart("q", u.Key, u.S3ID, 2, []byte("toolong"))
	if _, err := s.Join(ctx, u); !errors.Is(err, uploads.ErrIncomplete) {
		t.Fatalf("a part of another size: %v", err)
	}
	if done, _ := s.Done(ctx, u); len(done) != 1 || done[0] != 1 {
		t.Fatalf("done %v", done)
	}
	st.PutPart("q", u.Key, u.S3ID, 2, []byte("end"))
	for range 2 { // the second time as after a lost answer
		if typ, err := s.Join(ctx, u); err != nil || typ != "audio" {
			t.Fatalf("%s %v", typ, err)
		}
	}
	if err := s.Drop(ctx, u); err != nil || len(st.Keys()) != 0 {
		t.Fatalf("%v, left %v", err, st.Keys())
	}
	if _, err := s.Join(ctx, u); !errors.Is(err, uploads.ErrNotFound) {
		t.Errorf("after cancelling: %v", err)
	}
}

func TestLimitsAndSweep(t *testing.T) {
	ctx := context.Background()
	s, st, repo, now := service()
	if _, err := s.Start(ctx, uploads.Upload{UserID: "a", Size: uploads.MaxSize + 1}); !errors.Is(err, uploads.ErrTooLarge) {
		t.Fatal(err)
	}
	var first uploads.Upload
	for i := range uploads.MaxOpen {
		u, err := s.Start(ctx, uploads.Upload{UserID: "a", Size: 1})
		if err != nil {
			t.Fatal(err)
		}
		if i == 0 {
			first = u
		}
	}
	if _, err := s.Start(ctx, uploads.Upload{UserID: "a", Size: 1}); !errors.Is(err, uploads.ErrTooMany) {
		t.Fatal(err)
	}
	*now = now.Add(uploads.KeepFor + time.Minute)
	if _, err := s.Start(ctx, uploads.Upload{UserID: "a", Size: 1}); err != nil {
		t.Fatal(err)
	}
	if l, _ := repo.List(ctx, "a"); len(l) != 1 {
		t.Errorf("%d uploads after a day", len(l))
	}
	if _, err := st.ListParts(ctx, "q", first.Key, first.S3ID); !errors.Is(err, storage.ErrNotFound) {
		t.Errorf("its parts are still there: %v", err)
	}
}
