package postgres_test

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
)

// The builder on PostgreSQL: a draft changes nothing on the site, publishing
// makes a version, an old one comes back with one step, bad blocks and
// unreadable colours do not get out.
func TestSiteBuilder(t *testing.T) {
	svc, repo := cmsService(t)
	svc.SetSettingsStore(repo)
	svc.SetSiteDocs(repo)
	ctx := context.Background()
	admin := cms.Principal{UserID: "", Email: "boss@test.az", Role: cms.RoleSuperAdmin}
	id, err := repo.CreateUser(ctx, admin.Email, "$argon2id$x", []byte("x"), cms.RoleSuperAdmin)
	if err != nil {
		t.Fatal(err)
	}
	admin.UserID = id
	poem, err := svc.Save(ctx, admin, cms.ItemDoc{Kind: domain.KindPoem, Editorial: cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, SourceIDs: []string{}},
		Fields: []byte(`{"slug":"sb-p","title":"Şeir"}`)}, true)
	if err != nil {
		t.Fatal(err)
	}
	raw := func(s string) json.RawMessage { return json.RawMessage(s) }
	page := func(blocks string) json.RawMessage { return raw(`{"blocks":[` + blocks + `]}`) }
	const main = `{"id":"m","type":"main"}`

	for name, bad := range map[string]string{
		"html":                  `{"id":"a","type":"text","rich":{"az":{"type":"doc","content":[{"type":"html","content":[]}]}}}`,
		"tags in a title":       `{"id":"a","type":"cta","heading":{"az":"<script>"},"buttons":[{"label":{"az":"x"},"to":"/"}]}`,
		"javascript link":       `{"id":"a","type":"cta","heading":{"az":"x"},"buttons":[{"label":{"az":"x"},"to":"javascript:alert(1)"}]}`,
		"unknown type":          `{"id":"a","type":"embed"}`,
		"unknown field":         `{"id":"a","type":"banner","text":{"az":"x"},"css":"*{}"}`,
		"no such item":          `{"id":"a","type":"featured","kind":"ashiq","items":["none"]}`,
		"field of another type": `{"id":"a","type":"saz","limit":3}`,
		"same id":               `{"id":"m","type":"banner","text":{"az":"x"}}`,
	} {
		if _, err := svc.SaveSiteDraft(ctx, admin, "page:ashiqs", page(main+","+bad), 0); !errors.As(err, new(cms.ValidationError)) {
			t.Errorf("%s: %v", name, err)
		}
	}
	if _, err := svc.SaveSiteDraft(ctx, admin, "page:ashiqs", page(`{"id":"a","type":"saz"}`), 0); !errors.As(err, new(cms.ValidationError)) {
		t.Errorf("a list page without its list: %v", err)
	}
	// In the middle of the lineage stands one ashiq, nobody else.
	elesger, err := svc.Save(ctx, admin, cms.ItemDoc{Kind: domain.KindAshiq, Editorial: cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, SourceIDs: []string{}},
		Fields: []byte(`{"slug":"sb-a","displayName":"Aşıq","role":"ustad"}`)}, true)
	if err != nil {
		t.Fatal(err)
	}
	for items, ok := range map[string]bool{`"` + elesger.ID + `"`: true, `"` + poem.ID + `"`: false, `"` + elesger.ID + `","` + elesger.ID + `"`: false} {
		if _, err := svc.SaveSiteDraft(ctx, admin, "page:lineage-test", page(main+`,{"id":"a","type":"lineage","items":[`+items+`]}`), 0); (err == nil) != ok {
			t.Errorf("lineage with %s: %v", items, err)
		}
	}
	if err := svc.DropSiteDraft(ctx, admin, "page:lineage-test"); err != nil {
		t.Fatal(err)
	}
	// Text without any formatting is a text too.
	plain, err := svc.SaveSiteDraft(ctx, admin, "page:poems", page(main+`,{"id":"a","type":"text","rich":{"az":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Sadə mətn"}]}]}}}`), 0)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.PublishSiteDoc(ctx, admin, "page:poems", plain); err != nil {
		t.Fatalf("plain text: %v", err)
	}
	if p, err := svc.PublicPage(ctx, "page:poems"); err != nil || !strings.Contains(string(p.Blocks[1].Rich["az"]), "Sadə mətn") {
		t.Fatalf("%v %+v", err, p)
	}
	// A block may stay unfinished in a draft, but not on the site.
	half, err := svc.SaveSiteDraft(ctx, admin, "page:havas", page(main+`,{"id":"a","type":"quote"}`), 0)
	if err != nil {
		t.Fatalf("unfinished draft: %v", err)
	}
	if _, err := svc.PublishSiteDoc(ctx, admin, "page:havas", half); !errors.As(err, new(cms.ValidationError)) {
		t.Errorf("an empty quote is published: %v", err)
	}
	line := `{"id":"l","type":"line","lines":[{"text":"Bir misra","poemId":"` + poem.ID + `"}]}`
	rev, err := svc.SaveSiteDraft(ctx, admin, "page:ashiqs", page(main+","+line), 0)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.SaveSiteDraft(ctx, admin, "page:ashiqs", page(main), 0); !errors.Is(err, cms.ErrStale) {
		t.Errorf("over somebody's work: %v", err)
	}
	if _, err := svc.PublicPage(ctx, "page:ashiqs"); !errors.Is(err, cms.ErrNotFound) {
		t.Errorf("a draft is on the site: %v", err)
	}
	if n, err := svc.PublishSiteDoc(ctx, admin, "page:ashiqs", rev); err != nil || n != 1 {
		t.Fatalf("%d %v", n, err)
	}
	if p, err := svc.PublicPage(ctx, "page:ashiqs"); err != nil || len(p.Blocks) != 2 {
		t.Fatalf("%v %+v", err, p)
	}
	d, _, _ := svc.GetSiteDoc(ctx, admin, "page:ashiqs")
	if _, err := svc.PublishSiteDoc(ctx, admin, "page:ashiqs", d.Rev); !errors.As(err, new(cms.ValidationError)) {
		t.Errorf("nothing to publish: %v", err)
	}
	rev, err = svc.SaveSiteDraft(ctx, admin, "page:ashiqs", page(main), d.Rev)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.PublishSiteDoc(ctx, admin, "page:ashiqs", rev); err != nil {
		t.Fatal(err)
	}
	d, vs, _ := svc.GetSiteDoc(ctx, admin, "page:ashiqs")
	if len(vs) != 2 || d.Draft != nil {
		t.Fatalf("%+v %+v", d, vs)
	}
	if n, err := svc.RestoreSiteVersion(ctx, admin, "page:ashiqs", 1, d.Rev); err != nil || n != 3 {
		t.Fatalf("%d %v", n, err)
	}
	if p, _ := svc.PublicPage(ctx, "page:ashiqs"); len(p.Blocks) != 2 {
		t.Errorf("not the old one: %+v", p)
	}
	d, _, _ = svc.GetSiteDoc(ctx, admin, "page:ashiqs")
	if err := svc.ResetSiteDoc(ctx, admin, "page:ashiqs", d.Rev); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.PublicPage(ctx, "page:ashiqs"); !errors.Is(err, cms.ErrNotFound) {
		t.Errorf("still built: %v", err)
	}

	// A page of the owner's own.
	rev, err = svc.SaveSiteDraft(ctx, admin, "page:s/yubiley", raw(`{"title":{"az":"Yubiley"},"blocks":[{"id":"n","type":"news","limit":3}]}`), 0)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.PublishSiteDoc(ctx, admin, "page:s/yubiley", rev); err != nil {
		t.Fatal(err)
	}
	if doc, err := svc.Public(ctx); err != nil || doc.Pages["s/yubiley"].AZ != "Yubiley" {
		t.Errorf("%v %+v", err, doc.Pages)
	}
	if err := svc.DeleteSitePage(ctx, admin, "page:home"); err == nil {
		t.Error("the home page was deleted")
	}
	if err := svc.DeleteSitePage(ctx, admin, "page:s/yubiley"); err != nil {
		t.Error(err)
	}

	// Theme.
	rev, err = svc.SaveSiteDraft(ctx, admin, "theme", raw(`{"preset":"","colors":{"muted":"#aaaaaa"},"fonts":{"heading":"","body":""},"size":16,"radius":14}`), 0)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.PublishSiteDoc(ctx, admin, "theme", rev); err == nil || !strings.HasPrefix(err.Error(), "theme contrast: ") {
		t.Errorf("a pale theme went out: %v", err)
	}
	if rev, err = svc.SaveSiteDraft(ctx, admin, "theme", raw(`{"preset":"","colors":{"pom":"#7a1f1f"},"fonts":{"heading":"","body":""},"size":16,"radius":14}`), rev); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.PublishSiteDoc(ctx, admin, "theme", rev); err != nil {
		t.Fatal(err)
	}
	if css, v, err := svc.PublicTheme(ctx); err != nil || v != 1 || !strings.Contains(css, "--pom: #7a1f1f;") {
		t.Errorf("%v %d %s", err, v, css)
	}
	// Menus go the same way.
	if _, err := svc.SetDoc(ctx, admin, "footer", raw(`{"about":{"az":"Haqqımızda"}}`)); err != nil {
		t.Fatal(err)
	}
	if doc, _ := svc.Public(ctx); !strings.Contains(string(doc.Extra["footer"]), "Haqqımızda") {
		t.Errorf("%s", doc.Extra["footer"])
	}

	// What a block shows: published items only, the newest first.
	cat := service.NewCatalog(postgres.New(repo.Pool()))
	if got, err := cat.Cards(ctx, domain.KindPoem, []string{poem.ID}, 0, false); err != nil || len(got) != 0 {
		t.Errorf("a draft poem in a block: %v %v", err, got)
	}
	for _, k := range cms.ListKinds {
		for _, byTitle := range []bool{true, false} {
			if got, err := cat.Cards(ctx, k, nil, 2, byTitle); err != nil || len(got) > 2 {
				t.Errorf("%s: %v %d", k, err, len(got))
			}
		}
	}
}
