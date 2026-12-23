package postgres_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
)

// TestImageURLMayPointAtOurBucket: migrations 00012 and 00013. A mirrored picture keeps
// the public bucket address; anything that is no https address (http only for the dev store on localhost) is refused.
// Rolling back must work with mirrored pictures in the table.
func TestImageURLMayPointAtOurBucket(t *testing.T) {
	ctx := context.Background()
	pool := fresh(t, store.Dataset{})
	save := func(url string) error {
		_, err := postgres.Import(ctx, pool, store.Dataset{Images: []domain.Image{{
			Editorial: domain.Editorial{Workflow: domain.WfDraft, SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, UpdatedAt: time.Now().UTC()},
			ID:        "image-khachkars", Slug: "khachkars", Title: "Khachkars", SortKey: "khachkars", File: "Khachkars.jpg",
			URL: url, Licenses: []string{"CC BY-SA 3.0"},
		}}})
		return err
	}
	for _, bad := range []string{"", "research/images/a.webp", "javascript:alert(1)", "ftp://media.example/a.webp", "http://media.example/a.webp", "http://localhost.example/a.webp", "http://localhost@evil.example/a.webp", "https://", "https://media.example/", "https://media.example/a b.webp"} {
		if err := save(bad); err == nil || !strings.Contains(err.Error(), "images_url_check") {
			t.Errorf("%q: %v", bad, err)
		}
	}
	const ours = "https://media.example/research/images/0123456789abcdef0123.webp"
	for _, good := range []string{"https://upload.wikimedia.org/wikipedia/commons/d/dd/Khachkars.jpg", "http://localhost:8333/goyce-public/research/images/a.webp", ours} {
		if err := save(good); err != nil {
			t.Errorf("%q: %v", good, err)
		}
	}
	got, err := postgres.New(pool).Images().ByIDs(ctx, []string{"image-khachkars"}, store.AllStates)
	if err != nil || len(got) != 1 || got[0].URL != ours {
		t.Fatalf("stored %+v %v", got, err)
	}
	for {
		res, err := postgres.Migrate(ctx, dsn(t), "down")
		if err != nil {
			t.Fatalf("down with a mirrored picture: %v", err)
		}
		if res.To < 12 {
			break
		}
	}
	if _, err := postgres.Migrate(ctx, dsn(t), "up"); err != nil {
		t.Fatalf("up again: %v", err)
	}
}
