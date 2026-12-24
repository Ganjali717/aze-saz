package postgres_test

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// The author is chosen on the poem's own page, the performers on the
// tune's: the tie starts at the ashiq, whose open editor must notice it. A
// tune is tied to an ashiq only with a source.
func TestIncomingRelations(t *testing.T) {
	svc, repo := cmsService(t)
	svc.SetHistory(repo)
	ctx := context.Background()
	id, err := repo.CreateUser(ctx, "a@test.az", "$argon2id$x", []byte("x"), cms.RoleSuperAdmin)
	if err != nil {
		t.Fatal(err)
	}
	p := cms.Principal{UserID: id, Email: "a@test.az", Role: cms.RoleSuperAdmin}
	ed := cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, SourceIDs: []string{}}
	make := func(kind domain.Kind, fields string) cms.ItemDoc {
		t.Helper()
		d, err := svc.Save(ctx, p, cms.ItemDoc{Kind: kind, Editorial: ed, Fields: []byte(fields)}, true)
		if err != nil {
			t.Fatal(err)
		}
		return d
	}
	ashiq := make(domain.KindAshiq, `{"slug":"in-a","displayName":"Aşıq A","role":"ustad"}`)
	other := make(domain.KindAshiq, `{"slug":"in-b","displayName":"Aşıq B","role":"ustad"}`)
	poem := make(domain.KindPoem, `{"slug":"in-p","title":"P"}`)
	hava := make(domain.KindHava, `{"slug":"in-h","name":"H"}`)
	source := make(domain.KindSource, `{"slug":"in-s","title":"Kitab"}`)
	ref := func(d cms.ItemDoc) domain.Ref { return domain.Ref{Kind: d.Kind, ID: d.ID} }
	save := func(d cms.ItemDoc, in ...domain.Relation) (cms.ItemDoc, error) {
		cur, err := svc.Get(ctx, p, d.Kind, d.ID)
		if err != nil {
			t.Fatal(err)
		}
		return svc.SaveItem(ctx, p, cms.SaveInput{Doc: cms.ItemDoc{Kind: cur.Kind, ID: cur.ID, Editorial: cur.Editorial, Fields: cur.Fields, Rev: cur.Rev}, Incoming: &in})
	}

	got, err := save(poem, domain.Relation{Type: domain.RelAuthorOf, From: ref(ashiq)})
	if err != nil || len(got.Relations) != 1 || strings.Contains(strings.Join(got.Readiness.MissingRequired, ","), "ashiqId") {
		t.Fatalf("author: %v %+v", err, got)
	}
	// The editor of the ashiq started before: a save with the old list of
	// relations is refused instead of taking the poem away again.
	stale := []domain.Relation{}
	if _, err := svc.SaveItem(ctx, p, cms.SaveInput{Doc: cms.ItemDoc{Kind: ashiq.Kind, ID: ashiq.ID, Editorial: ed, Fields: ashiq.Fields, Rev: ashiq.Rev}, Relations: &stale}); !errors.Is(err, cms.ErrStale) {
		t.Fatalf("the ashiq did not notice: %v", err)
	}
	// Another author: only the changed ties move, unchanged saves write nothing.
	if got, err = save(poem, domain.Relation{Type: domain.RelAuthorOf, From: ref(other)}); err != nil || len(got.Relations) != 1 || got.Relations[0].From != ref(other) {
		t.Fatalf("%v %+v", err, got.Relations)
	}
	before, _ := svc.Get(ctx, p, other.Kind, other.ID)
	if _, err = save(poem, got.Relations...); err != nil {
		t.Fatal(err)
	}
	if after, _ := svc.Get(ctx, p, other.Kind, other.ID); after.Rev != before.Rev {
		t.Error("an unchanged tie touched the ashiq")
	}

	if _, err := save(hava, domain.Relation{Type: domain.RelPerformed, From: ref(ashiq)}); err == nil || !strings.Contains(err.Error(), "needs a source") {
		t.Errorf("a tune without a source: %v", err)
	}
	if got, err = save(hava, domain.Relation{Type: domain.RelPerformed, From: ref(ashiq), SourceID: &source.ID}); err != nil || len(got.Relations) != 1 {
		t.Fatalf("%v %+v", err, got.Relations)
	}
	for name, bad := range map[string]domain.Relation{
		"wrong kinds": {Type: domain.RelPerformed, From: ref(poem), SourceID: &source.ID},
		"no such":     {Type: domain.RelPerformed, From: domain.Ref{Kind: domain.KindAshiq, ID: "none"}, SourceID: &source.ID},
	} {
		if _, err := save(hava, bad); !errors.As(err, new(cms.ValidationError)) {
			t.Errorf("%s: %v", name, err)
		}
	}
	titles, err := svc.Titles(ctx, p, []domain.Ref{ref(ashiq), ref(source), {Kind: domain.KindHava, ID: "none"}})
	if err != nil || len(titles) != 2 || titles[ref(ashiq)] != "Aşıq A" || titles[ref(source)] != "Kitab" {
		t.Errorf("%v %v", err, titles)
	}
}
