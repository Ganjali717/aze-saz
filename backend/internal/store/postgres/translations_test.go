package postgres_test

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
)

// A translation is a draft until an editor who may publish marks it ready;
// only then the site shows it, field by field, over the Azerbaijani text.
func TestTranslations(t *testing.T) {
	svc, repo, user, ref := teamEnv(t)
	svc.SetTranslations(repo)
	ctx := context.Background()
	sci, ed := user("sci@test.az", cms.RoleScienceEditor), user("ed@test.az", cms.RoleContentEditor)
	for _, s := range []domain.Workflow{domain.WfInEdit, domain.WfInReview, domain.WfApproved, domain.WfPublished} {
		if _, err := svc.Transition(ctx, sci, ref.Kind, ref.ID, s); err != nil {
			t.Fatal(err)
		}
	}
	cat := service.NewCatalog(postgres.New(repo.Pool())).WithTranslations(repo.Ready)
	site := func(lang string) service.NewsDetail {
		t.Helper()
		n, err := cat.NewsItem(service.WithLang(ctx, lang), "plan")
		if err != nil {
			t.Fatal(err)
		}
		return n
	}
	save := func(p cms.Principal, status string, base *time.Time, fields map[string]string) (cms.Translation, error) {
		return svc.SaveTranslation(ctx, p, ref, cms.Translation{Lang: "en", Status: status, Fields: fields,
			Rich: domain.RichDocs{"body": json.RawMessage(`{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Text "},{"type":"text","marks":[{"type":"bold"}],"text":"bold"}]}]}`)}}, base)
	}
	first, err := save(ed, cms.TrChecking, nil, map[string]string{"title": " The plan ", "lead": ""})
	if err != nil || first.Fields["title"] != "The plan" || first.Fields["body"] != "Text bold" {
		t.Fatalf("%v %+v", err, first)
	}
	if n := site("en"); n.Title != "Plan" || n.Lang != "" {
		t.Errorf("a draft is on the site: %q", n.Title)
	}
	if _, err := save(ed, cms.TrReady, &first.UpdatedAt, first.Fields); !errors.Is(err, cms.ErrForbidden) {
		t.Errorf("a content editor publishes a translation: %v", err)
	}
	if _, err := save(sci, cms.TrChecking, nil, first.Fields); !errors.Is(err, cms.ErrStale) {
		t.Errorf("over a colleague's work: %v", err)
	}
	if _, err := save(sci, cms.TrReady, &first.UpdatedAt, map[string]string{"lead": "x"}); !errors.As(err, new(cms.ValidationError)) {
		t.Errorf("ready without a title: %v", err)
	}
	if _, err := save(sci, cms.TrReady, &first.UpdatedAt, map[string]string{"slug": "x"}); !errors.As(err, new(cms.ValidationError)) {
		t.Errorf("not a text: %v", err)
	}
	if _, err := save(sci, cms.TrReady, &first.UpdatedAt, map[string]string{"title": "The plan"}); err != nil {
		t.Fatal(err)
	}
	n := site("en")
	if n.Title != "The plan" || n.Lead != "Qısa" || *n.Body != "Text bold" || n.Lang != "en" || len(n.Rich["body"]) == 0 {
		t.Errorf("on the site: %q %q %v %q", n.Title, n.Lead, *n.Body, n.Lang)
	}
	if n := site("ru"); n.Title != "Plan" {
		t.Errorf("Russian is not there yet: %q", n.Title)
	}
	if n := site("az"); n.Title != "Plan" || len(n.Rich) != 0 {
		t.Errorf("Azerbaijani: %q", n.Title)
	}

	// The original changes: the translation says it is behind.
	doc, _ := svc.Get(ctx, sci, ref.Kind, ref.ID)
	doc.Fields = json.RawMessage(`{"slug":"plan","title":"Yeni plan","body":"Mətn","lead":"Qısa","category":"Tədbir","date":null}`)
	if _, err := svc.Save(ctx, sci, doc, false); err != nil {
		t.Fatal(err)
	}
	list, err := svc.ItemTranslations(ctx, ed, ref)
	if err != nil || len(list) != 1 || !list[0].Stale {
		t.Errorf("%v %+v", err, list)
	}
	page, err := svc.ListTranslations(ctx, ed, domain.KindNews, "none", cms.Paging{Page: 1, Size: 50})
	if err != nil || page.Counts.EN != 1 || page.Counts.RU != 0 || page.Counts.Total == 0 {
		t.Errorf("%v %+v", err, page.Counts)
	}
	found := false
	for _, r := range page.Items {
		found = found || (r.ID == ref.ID && r.Title == "Yeni plan" && r.EN == cms.TrReady && r.RU == "")
	}
	if !found {
		t.Errorf("not in the list: %+v", page.Items)
	}
}
