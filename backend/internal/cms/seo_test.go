package cms_test

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

func seoEnv(t *testing.T) (*cms.Service, context.Context) {
	t.Helper()
	svc, repo := histEnv(t)
	svc.SetSEOStore(repo)
	return svc, context.Background()
}

func str(s string) *string { return &s }

// SEO fields are validated, saved with the item, audited, versioned and
// served by kind/slug to the public heads.
func TestSEOFields(t *testing.T) {
	svc, ctx := seoEnv(t)
	doc, err := svc.Save(ctx, content, ashiq("s", "S"), true)
	if err != nil {
		t.Fatal(err)
	}
	var ve cms.ValidationError
	for _, bad := range []cms.SEO{
		{Title: str("<script>")},
		{OGImage: str("javascript:alert(1)")},
		{OGImage: str("//evil.example/x.png")},
		{OGImage: str("http://insecure.example/x.png")},
		{Description: str(string(make([]rune, 301)))},
	} {
		d := doc
		d.SEO = &bad
		if _, err := svc.Save(ctx, content, d, false); !errors.As(err, &ve) {
			t.Errorf("accepted %+v: %v", bad, err)
		}
	}
	doc.SEO = &cms.SEO{Title: str("  Başlıq  "), OGImage: str("/og/s.png"), NoIndex: true}
	saved, err := svc.Save(ctx, content, doc, false)
	if err != nil {
		t.Fatal(err)
	}
	if saved.SEO == nil || *saved.SEO.Title != "Başlıq" || saved.SEO.Description != nil || !saved.SEO.NoIndex {
		t.Fatalf("seo: %+v", saved.SEO)
	}
	if v, ok := svc.SEOFor(ctx, domain.KindAshiq, "s"); !ok || *v.Title != "Başlıq" {
		t.Fatalf("SEOFor: %+v %v", v, ok)
	}
	// Not sent = unchanged; an empty block removes the override.
	saved.SEO = nil
	if saved, err = svc.Save(ctx, content, saved, false); err != nil || saved.SEO == nil {
		t.Fatalf("seo dropped when not sent: %+v %v", saved.SEO, err)
	}
	saved.SEO = &cms.SEO{}
	if saved, err = svc.Save(ctx, content, saved, false); err != nil || saved.SEO != nil {
		t.Fatalf("empty seo kept: %+v %v", saved.SEO, err)
	}
	vd, err := svc.Version(ctx, content, doc.Kind, doc.ID, 2)
	if err != nil || vd.Diff["seo.title"] == nil {
		t.Fatalf("version diff without seo: %+v %v", vd.Diff, err)
	}
}

// Changing a slug adds a 301 from the old page; chains are flattened and
// loops refused.
func TestRedirects(t *testing.T) {
	svc, ctx := seoEnv(t)
	doc, err := svc.Save(ctx, content, ashiq("kohne", "K"), true)
	if err != nil {
		t.Fatal(err)
	}
	doc.Fields = json.RawMessage(`{"slug":"orta","displayName":"K"}`)
	if doc, err = svc.Save(ctx, content, doc, false); err != nil {
		t.Fatal(err)
	}
	doc.Fields = json.RawMessage(`{"slug":"yeni","displayName":"K"}`)
	if _, err = svc.Save(ctx, content, doc, false); err != nil {
		t.Fatal(err)
	}
	for from, want := range map[string]string{"/ashiq/kohne": "/ashiq/yeni", "/ashiq/orta": "/ashiq/yeni", "/ashiq/orta/": "/ashiq/yeni"} {
		if to, ok := svc.Redirect(ctx, from); !ok || to != want {
			t.Errorf("%s → %q %v, want %s", from, to, ok, want)
		}
	}
	if _, ok := svc.Redirect(ctx, "/ashiq/yeni"); ok {
		t.Error("current page redirected")
	}

	if _, err := svc.Redirects(ctx, content, cms.Paging{Page: 1, Size: 50}); !errors.Is(err, cms.ErrForbidden) {
		t.Fatalf("content editor manages redirects: %v", err)
	}
	var ve cms.ValidationError
	for _, bad := range []cms.Redirect{
		{From: "/ashiq/yeni", To: "/ashiq/kohne"}, // loop through the chain
		{From: "/x", To: "/x"},
		{From: "x", To: "/y"},
		{From: "/a", To: "https://evil.example/"},
		{From: "//evil", To: "/y"},
		{From: "/api/v1/meta", To: "/"},
		{From: "/cms/login", To: "/"},
	} {
		if _, err := svc.AddRedirect(ctx, science, bad); !errors.As(err, &ve) {
			t.Errorf("accepted %+v: %v", bad, err)
		}
	}
	r, err := svc.AddRedirect(ctx, science, cms.Redirect{From: "/kohne-sehife/", To: "/ashiq/kohne?tab=bio", Note: str("köhnə sayt")})
	if err != nil {
		t.Fatal(err)
	}
	if r.From != "/kohne-sehife" || r.To != "/ashiq/yeni" {
		t.Fatalf("not flattened: %+v", r)
	}
	if err := svc.DeleteRedirect(ctx, science, r.ID); err != nil {
		t.Fatal(err)
	}
	if _, ok := svc.Redirect(ctx, "/kohne-sehife"); ok {
		t.Fatal("deleted redirect still served")
	}
	if err := svc.DeleteRedirect(ctx, science, r.ID); !errors.Is(err, cms.ErrNotFound) {
		t.Fatalf("second delete: %v", err)
	}
}
