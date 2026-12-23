package postgres_test

import (
	"context"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

func TestSEOStoreOnPostgres(t *testing.T) {
	_, repo := cmsService(t)
	ctx := context.Background()
	page, err := repo.List(ctx, cms.ListParams{Kind: domain.KindAshiq, Kinds: cms.EditableKinds, Limit: 5})
	if err != nil || len(page.Items) == 0 {
		t.Fatalf("fixture: %v", err)
	}
	it := page.Items[0]
	title := "Başlıq"
	if err := repo.PutSEO(ctx, it.Kind, it.ID, cms.SEO{Title: &title, NoIndex: true}); err != nil {
		t.Fatal(err)
	}
	v, err := repo.SEO(ctx, it.Kind, it.ID)
	if err != nil || v.Title == nil || *v.Title != title || !v.NoIndex {
		t.Fatalf("seo: %+v %v", v, err)
	}
	all, err := repo.AllSEO(ctx)
	if err != nil || len(all) != 1 || all[0].Slug != it.Slug {
		t.Fatalf("all: %+v %v", all, err)
	}
	if err := repo.PutSEO(ctx, it.Kind, it.ID, cms.SEO{}); err != nil {
		t.Fatal(err)
	}
	if all, _ = repo.AllSEO(ctx); len(all) != 0 {
		t.Fatal("empty SEO not deleted")
	}
	if err := repo.PutSEO(ctx, domain.KindAshiq, "no-such-item", cms.SEO{NoIndex: true}); err == nil {
		t.Fatal("SEO for a missing item accepted")
	}

	now := time.Now().UTC().Truncate(time.Second)
	id1, err := repo.AddRedirect(ctx, cms.Redirect{From: "/a", To: "/b", ActorEmail: "x@test.az", CreatedAt: now})
	if err != nil {
		t.Fatal(err)
	}
	id2, err := repo.AddRedirect(ctx, cms.Redirect{From: "/a", To: "/c", ActorEmail: "x@test.az", CreatedAt: now})
	if err != nil || id2 != id1 {
		t.Fatalf("upsert: %d %d %v", id1, id2, err)
	}
	if _, err := repo.AddRedirect(ctx, cms.Redirect{From: "no-slash", To: "/c", ActorEmail: "x@test.az", CreatedAt: now}); err == nil {
		t.Fatal("check constraint did not hold")
	}
	rs, err := repo.Redirects(ctx)
	if err != nil || len(rs) != 1 || rs[0].To != "/c" {
		t.Fatalf("redirects: %+v %v", rs, err)
	}
	if err := repo.DeleteRedirect(ctx, id1); err != nil {
		t.Fatal(err)
	}
	if err := repo.DeleteRedirect(ctx, id1); err != cms.ErrNotFound {
		t.Fatalf("second delete: %v", err)
	}
}
