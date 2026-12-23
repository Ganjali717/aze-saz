package postgres_test

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
	"github.com/Ganjali717/aze-saz/backend/internal/store/storetest"
)

// The main picture of an item: only a picture of the library, with crop and
// focal point inside it; the site gets it once the picture is published.
func TestItemImage(t *testing.T) {
	pool := fresh(t, storetest.Fixture())
	ctx := context.Background()
	keys, err := auth.ParseKeys(strings.Repeat("7c", 32))
	if err != nil {
		t.Fatal(err)
	}
	repo := postgres.NewCMS(pool)
	svc := cms.NewService(repo, repo, repo, keys, slog.New(slog.NewTextHandler(io.Discard, nil)))
	id, err := repo.CreateUser(ctx, "img@test.az", "$argon2id$x", []byte("x"), cms.RoleSuperAdmin)
	if err != nil {
		t.Fatal(err)
	}
	p := cms.Principal{UserID: id, Email: "img@test.az", Role: cms.RoleSuperAdmin}
	ed := cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, SourceIDs: []string{"src-1"}, Unknown: nil}
	save := func(kind domain.Kind, fields string) (cms.ItemDoc, error) {
		return svc.Save(ctx, p, cms.ItemDoc{Kind: kind, Editorial: ed, Fields: []byte(fields)}, true)
	}
	pic, err := save(domain.KindMedia, `{"slug":"img-foto","title":"Foto","kind":"image","type":"diger","author":"Müəllif"}`)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := save(domain.KindMedia, `{"slug":"img-ses","title":"Səs","kind":"audio","type":"diger"}`); err != nil {
		t.Fatal(err)
	}
	for name, bad := range map[string]string{
		"a recording":       `{"mediaId":"media-img-ses"}`,
		"no such":           `{"mediaId":"none"}`,
		"crop outside":      `{"mediaId":"media-img-foto","crop":{"x":60,"y":0,"w":50,"h":50}}`,
		"focus outside":     `{"mediaId":"media-img-foto","focus":{"x":101,"y":0}}`,
		"something unknown": `{"mediaId":"media-img-foto","html":"<b>"}`,
	} {
		if _, err := save(domain.KindNews, `{"slug":"img-bad","title":"X","category":"diger","lead":"","image":`+bad+`}`); !errors.As(err, new(cms.ValidationError)) {
			t.Errorf("%s: %v", name, err)
		}
	}
	if _, err := save(domain.KindSource, `{"slug":"img-src","title":"X","image":{"mediaId":"media-img-foto"}}`); !errors.As(err, new(cms.ValidationError)) {
		t.Errorf("a source has no picture: %v", err)
	}
	news, err := save(domain.KindNews, `{"slug":"img-news","title":"X","category":"diger","lead":"","image":{"mediaId":"media-img-foto","alt":" Şəkil ","caption":"","focus":{"x":30,"y":20},"crop":{"x":10,"y":10,"w":50,"h":50}}}`)
	if err != nil {
		t.Fatal(err)
	}
	var got struct {
		Image *domain.ItemImage `json:"image"`
	}
	if err := json.Unmarshal(news.Fields, &got); err != nil || got.Image == nil || got.Image.Alt != "Şəkil" || got.Image.Focus.X != 30 || got.Image.Crop.W != 50 {
		t.Fatalf("%v %s", err, news.Fields)
	}

	if err := repo.SetWorkflow(ctx, news.Kind, news.ID, domain.WfPublished, news.UpdatedAt); err != nil {
		t.Fatal(err)
	}
	cat := service.NewCatalog(postgres.New(pool)).WithMediaFiles(func(_ context.Context, ms []domain.MediaAsset) (map[string]*domain.MediaFiles, error) {
		out := map[string]*domain.MediaFiles{}
		for _, m := range ms {
			out[m.ID] = &domain.MediaFiles{Images: []domain.ImageSrc{{URL: "https://cdn/x.webp", Width: 640}}}
		}
		return out, nil
	})
	if n, err := cat.NewsItem(ctx, "img-news"); err != nil || n.Picture != nil {
		t.Fatalf("a draft picture is on the site: %v %+v", err, n.Picture)
	}
	if err := repo.SetWorkflow(ctx, pic.Kind, pic.ID, domain.WfPublished, pic.UpdatedAt); err != nil {
		t.Fatal(err)
	}
	n, err := cat.NewsItem(ctx, "img-news")
	if err != nil || n.Picture == nil || n.Picture.Alt != "Şəkil" || *n.Picture.Author != "Müəllif" || len(n.Picture.Srcs) != 1 {
		t.Fatalf("%v %+v", err, n.Picture)
	}
}
