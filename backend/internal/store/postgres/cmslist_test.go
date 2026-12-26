package postgres_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
	"github.com/Ganjali717/aze-saz/backend/internal/store/storetest"
)

// The CMS list on PostgreSQL: paging visits every item once in both orders,
// every filter works, the tabs count the same filter.
func TestCMSList(t *testing.T) {
	svc, repo := cmsService(t)
	svc.SetHistory(repo)
	ctx := context.Background()
	uid, err := repo.CreateUser(ctx, "nigar@test.az", "$argon2id$x", []byte("x"), cms.RoleSuperAdmin)
	if err != nil {
		t.Fatal(err)
	}
	p := cms.Principal{UserID: uid, Email: "nigar@test.az", Role: cms.RoleSuperAdmin}
	at := time.Now().UTC().Truncate(time.Second)
	add := func(kind domain.Kind, id string, when time.Time, sources []string, fields string) {
		t.Helper()
		if err := repo.Save(ctx, cms.ItemDoc{Kind: kind, ID: id, Workflow: domain.WfDraft, UpdatedAt: when,
			Editorial: cms.EditorialDoc{SourceStatus: domain.SrcOral, Rights: domain.RightsUnknown, SourceIDs: sources}, Fields: []byte(fields)}, true); err != nil {
			t.Fatalf("%s: %v", id, err)
		}
	}
	// Many with one time (an import) and the same id in two kinds.
	for i := range 23 {
		add(domain.KindNews, fmt.Sprintf("same-%d", i), at, nil, fmt.Sprintf(`{"id":"same-%d","slug":"n-%d","title":"Xəbər","lead":"x"}`, i, i))
		add(domain.KindGlossary, fmt.Sprintf("same-%d", i), at, nil, fmt.Sprintf(`{"id":"same-%d","slug":"g-%d","term":"Xəbər"}`, i, i))
	}
	add(domain.KindPoem, "poem-daglar", at.Add(time.Hour), []string{"src-1"}, `{"id":"poem-daglar","slug":"daglar","title":"Dağlar","genre":"qosma","chapters":[],"text":{"original":"Bahar Fəsli İŞIQ","variants":[]}}`)
	if err := repo.SetRelations(ctx, domain.Ref{Kind: domain.KindAshiq, ID: "a-elesger"}, []domain.Relation{{ID: "r-1", Type: domain.RelAuthorOf,
		From: domain.Ref{Kind: domain.KindAshiq, ID: "a-elesger"}, To: domain.Ref{Kind: domain.KindPoem, ID: "poem-daglar"}, Status: domain.SrcChecking}}); err != nil {
		t.Fatal(err)
	}
	list := func(lp cms.ListParams) cms.ItemPage {
		t.Helper()
		page, err := svc.List(ctx, p, lp)
		if err != nil {
			t.Fatal(err)
		}
		return page
	}

	first := list(cms.ListParams{Limit: 7})
	total := 0
	for _, n := range first.Counts {
		total += n
	}
	if first.Counts[domain.KindNews] < 23 || first.Counts[domain.KindGlossary] < 23 {
		t.Fatalf("counts %v", first.Counts)
	}
	if first.Items[0].ID != "poem-daglar" {
		t.Errorf("the newest change is %s", first.Items[0].ID)
	}
	if d := first.Items[0]; d.Detail.Author != "Ələsgər" || d.Detail.Genre != "qosma" || d.Title != "Dağlar" || d.Filled != 71 || fmt.Sprint(d.MissingRequired, d.MissingRecommended) != "[rights] [topic]" {
		t.Errorf("row: %+v", d)
	}
	for _, byTitle := range []bool{false, true} {
		seen := map[string]bool{}
		var after *cms.ListCursor
		for {
			page := list(cms.ListParams{Limit: 7, ByTitle: byTitle, After: after})
			for _, it := range page.Items {
				k := string(it.Kind) + "/" + it.ID
				if seen[k] {
					t.Fatalf("byTitle=%v: %s twice", byTitle, k)
				}
				seen[k] = true
			}
			if after != nil && page.Counts != nil {
				t.Error("counts on a later page")
			}
			if after = page.Next; after == nil {
				break
			}
		}
		if len(seen) != total {
			t.Errorf("byTitle=%v: %d of %d items", byTitle, len(seen), total)
		}
	}

	if err := repo.PutWork(ctx, domain.KindPoem, "poem-daglar", cms.Work{Assignee: &cms.Person{ID: uid}, Tags: []string{"bahar", "yoxla"}}); err != nil {
		t.Fatal(err)
	}
	only := func(name string, lp cms.ListParams, want bool) {
		t.Helper()
		page := list(lp)
		found := false
		for _, it := range page.Items {
			found = found || it.ID == "poem-daglar"
		}
		if found != want || (want && page.Counts[domain.KindPoem] != 1) {
			t.Errorf("%s: found=%v, want %v, counts %v", name, found, want, page.Counts)
		}
	}
	only("me", cms.ListParams{Assignee: cms.FilterMe}, true)
	only("id", cms.ListParams{Assignee: uid}, true)
	only("nobody", cms.ListParams{Assignee: cms.FilterNone, Limit: 100}, false)
	only("tag", cms.ListParams{Tag: "bahar"}, true)
	only("other tag", cms.ListParams{Tag: "bah"}, false)
	only("has sources", cms.ListParams{Source: cms.FilterAny, Kind: domain.KindPoem}, true)
	only("no sources", cms.ListParams{Source: cms.FilterNone, Limit: 100}, false)
	only("oral", cms.ListParams{Source: "oral"}, true)
	only("checking", cms.ListParams{Source: "checking", Limit: 100}, false)
	only("draft", cms.ListParams{Workflow: domain.WfDraft}, true)
	only("published", cms.ListParams{Workflow: domain.WfPublished, Limit: 100}, false)
	only("text of the poem", cms.ListParams{Text: "isiq fesli"}, true)
	only("title and text", cms.ListParams{Text: "DAĞLAR bahar"}, true)
	only("a JSON key is not text", cms.ListParams{Text: "original"}, false)
	only("slug", cms.ListParams{Text: "daglar"}, true)

	for _, bad := range []cms.ListParams{{Assignee: "x' OR 1=1"}, {Source: "x"}, {Kind: "image"}, {Workflow: "x"}} {
		if _, err := svc.List(ctx, p, bad); err == nil {
			t.Errorf("%+v accepted", bad)
		}
	}

	// The trash keeps the assignee and the tags.
	if err := svc.Delete(ctx, p, domain.KindPoem, "poem-daglar"); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.RestoreTrash(ctx, p, domain.KindPoem, "poem-daglar"); err != nil {
		t.Fatal(err)
	}
	w, err := repo.Work(ctx, domain.KindPoem, "poem-daglar")
	if err != nil || w.Assignee == nil || w.Assignee.Email != "nigar@test.az" || len(w.Tags) != 2 {
		t.Errorf("after the trash: %+v %v", w, err)
	}
	if tags, err := svc.Tags(ctx, p); err != nil || len(tags) != 2 {
		t.Errorf("tags %v %v", tags, err)
	}
}

// az_fold (SQL) folds the way search.Fold does.
func TestAzFold(t *testing.T) {
	pool := fresh(t, storetest.Fixture())
	for _, s := range []string{"Aşıq Ələsgər", "İŞIQ ışıq IĞDIR", "ÖÜÇĞ öüçğ ŞƏKİ", "Göyçə 1821–1926", "plain ASCII"} {
		var got string
		if err := pool.QueryRow(context.Background(), "SELECT az_fold($1)", s).Scan(&got); err != nil {
			t.Fatal(err)
		}
		if got != search.Fold(s) {
			t.Errorf("%q: SQL %q, Go %q", s, got, search.Fold(s))
		}
	}
}

// Saved views on PostgreSQL: one's own only, a name once.
func TestViewsOnPostgres(t *testing.T) {
	_, repo := cmsService(t)
	ctx := context.Background()
	var ids []string
	for _, e := range []string{"a@test.az", "b@test.az"} {
		id, err := repo.CreateUser(ctx, e, "$argon2id$x", []byte("x"), cms.RoleContentEditor)
		if err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}
	v, err := repo.AddView(ctx, ids[0], cms.View{Name: "Mənimkilər", Query: "assignee=me"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := repo.AddView(ctx, ids[0], cms.View{Name: "Mənimkilər"}); !errors.Is(err, cms.ErrConflict) {
		t.Errorf("same name: %v", err)
	}
	if _, err := repo.AddView(ctx, ids[1], cms.View{Name: "Mənimkilər"}); err != nil {
		t.Errorf("another editor's name: %v", err)
	}
	if err := repo.DeleteView(ctx, ids[1], v); !errors.Is(err, cms.ErrNotFound) {
		t.Errorf("another editor's view: %v", err)
	}
	if err := repo.DeleteView(ctx, ids[0], v); err != nil {
		t.Error(err)
	}
	if vs, err := repo.Views(ctx, ids[0]); err != nil || len(vs) != 0 {
		t.Errorf("%v %v", vs, err)
	}
}

// The whole way on PostgreSQL: export a type, change a cell, preview
// (nothing is written, the database's own checks answer), import.
func TestCSVOnPostgres(t *testing.T) {
	svc, repo := cmsService(t)
	ctx := context.Background()
	uid, err := repo.CreateUser(ctx, "a@test.az", "$argon2id$x", []byte("x"), cms.RoleSuperAdmin)
	if err != nil {
		t.Fatal(err)
	}
	p := cms.Principal{UserID: uid, Email: "a@test.az", Role: cms.RoleSuperAdmin}
	for _, k := range cms.EditableKinds {
		var b bytes.Buffer
		if err := svc.ExportCSV(ctx, p, cms.ListParams{Kind: k}, false, &b); err != nil {
			t.Fatal(err)
		}
		if strings.Count(b.String(), "\n") < 2 {
			continue // the fixture has none
		}
		rep, err := svc.ImportCSV(ctx, p, b.Bytes(), false, 0, 0)
		if err != nil {
			t.Fatalf("%s: %v", k, err)
		}
		for _, r := range rep.Rows {
			if r.Status != cms.RowSame {
				t.Errorf("%s: an untouched export changes %+v", k, r)
			}
		}
	}
	file := []byte("kind;id;slug;displayName;name;role;period;bio\n" +
		"ashiq;a-elesger;;;;;;yeni mətn\n" +
		"ashiq;;yeni;Aşıq Yeni;Yeni;ustad;XX əsr;\n" +
		"ashiq;;rolsuz;Aşıq Rolsuz;Rolsuz;kral;XX əsr;\n" +
		"ashiq;;elesger;Aşıq Ələsgər;Ələsgər;ustad;XIX əsr;\n")
	taken, err := svc.Get(ctx, p, domain.KindAshiq, "a-elesger")
	if err != nil {
		t.Fatal(err)
	}
	var f map[string]any
	_ = json.Unmarshal(taken.Fields, &f)
	file = bytes.Replace(file, []byte(";;elesger;"), []byte(";;"+f["slug"].(string)+";"), 1)
	for _, apply := range []bool{false, true} {
		rep, err := svc.ImportCSV(ctx, p, file, apply, 0, 10)
		if err != nil {
			t.Fatal(err)
		}
		var got []string
		for _, r := range rep.Rows {
			got = append(got, r.Status+" "+r.Code)
		}
		if fmt.Sprint(got) != "[update  create  error invalid error conflict]" {
			t.Errorf("apply=%v: %q %+v", apply, got, rep.Rows)
		}
		if _, err := svc.Get(ctx, p, domain.KindAshiq, "ashiq-yeni"); apply != (err == nil) {
			t.Errorf("apply=%v: the new ashiq: %v", apply, err)
		}
	}
}

// «Naməlum» is stored, counts as filled, goes away with a real value and
// survives the CSV; an item without its required fields is not published.
func TestUnknownDatesAndPublishGate(t *testing.T) {
	svc, repo := cmsService(t)
	ctx := context.Background()
	uid, err := repo.CreateUser(ctx, "a@test.az", "$argon2id$x", []byte("x"), cms.RoleSuperAdmin)
	if err != nil {
		t.Fatal(err)
	}
	p := cms.Principal{UserID: uid, Email: "a@test.az", Role: cms.RoleSuperAdmin}
	ed := cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, SourceIDs: []string{"src-1"}, Unknown: []string{"date"}}
	doc, err := svc.Save(ctx, p, cms.ItemDoc{Kind: domain.KindNews, Editorial: ed, Fields: []byte(`{"slug":"x","title":"Xəbər","category":"","date":null,"lead":"","body":null}`)}, true)
	if err != nil {
		t.Fatal(err)
	}
	if fmt.Sprint(doc.Editorial.Unknown, doc.Readiness.MissingRequired) != "[date] [body]" {
		t.Fatalf("%v %+v", doc.Editorial.Unknown, doc.Readiness)
	}
	for _, to := range []domain.Workflow{domain.WfInEdit, domain.WfInReview, domain.WfApproved} {
		if _, err := svc.Transition(ctx, p, doc.Kind, doc.ID, to); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := svc.Transition(ctx, p, doc.Kind, doc.ID, domain.WfPublished); err == nil || err.Error() != "required before publishing: body" {
		t.Fatalf("published without a text: %v", err)
	}
	doc.Rev = 0
	doc.Fields = []byte(`{"slug":"x","title":"Xəbər","category":"","date":null,"lead":"","body":"Mətn"}`)
	if _, err = svc.Save(ctx, p, doc, false); err != nil {
		t.Fatal(err)
	}
	if doc, err = svc.Transition(ctx, p, doc.Kind, doc.ID, domain.WfPublished); err != nil {
		t.Fatalf("complete item: %v", err)
	}
	var b bytes.Buffer
	if err := svc.ExportCSV(ctx, p, cms.ListParams{Kind: domain.KindNews}, false, &b); err != nil || !strings.Contains(b.String(), ";naməlum;") {
		t.Fatalf("export %v %q", err, b.String())
	}
	rep, err := svc.ImportCSV(ctx, p, b.Bytes(), false, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range rep.Rows {
		if r.Status != cms.RowSame {
			t.Errorf("round trip changes %+v", r)
		}
	}
	doc.Rev = 0
	doc.Fields = []byte(`{"slug":"x","title":"Xəbər","category":"","date":"2026-12-23","lead":"","body":"Mətn"}`)
	if doc, err = svc.Save(ctx, p, doc, false); err != nil || len(doc.Editorial.Unknown) != 0 {
		t.Errorf("a real date keeps the mark: %v %v", doc.Editorial.Unknown, err)
	}
	doc.Editorial.Unknown = []string{"title"}
	if _, err := svc.Save(ctx, p, doc, false); err == nil {
		t.Error("a title may be marked unknown")
	}
}

// «mətnsiz» (Ganjali 25.12): the poems that wait for their text; a text
// entered in the office takes the poem off the list and puts it on the site.
func TestPoemGetsItsText(t *testing.T) {
	svc, repo := cmsService(t)
	ctx := context.Background()
	p := cms.Principal{UserID: "x", Email: "nigar@test.az", Role: cms.RoleSuperAdmin}
	save := func(text string) {
		t.Helper()
		_ = repo.Save(ctx, cms.ItemDoc{Kind: domain.KindPoem, ID: "poem-x", Workflow: domain.WfPublished, UpdatedAt: time.Now().UTC(),
			Editorial: cms.EditorialDoc{SourceStatus: domain.SrcOral, Rights: domain.RightsOpen},
			Fields:    []byte(`{"id":"poem-x","slug":"x","title":"X","genre":"qosma","chapters":[],"text":{"published":"` + text + `","variants":[]}}`)}, text == "")
	}
	bare := func() (n int) {
		page, err := svc.List(ctx, p, cms.ListParamsOf(url.Values{"text": {"none"}}))
		if err != nil {
			t.Fatal(err)
		}
		for _, it := range page.Items {
			if it.Kind != domain.KindPoem {
				t.Errorf("%s has nothing to do here", it.Kind)
			}
			if it.ID == "poem-x" {
				n++
			}
		}
		if page.Counts[domain.KindNews] != 0 || page.Counts[domain.KindPoem] != len(page.Items) {
			t.Errorf("counts %v", page.Counts)
		}
		return n
	}
	public := func() bool {
		got, err := postgres.New(repo.Pool()).Poems().ByIDs(ctx, []string{"poem-x"}, store.PublicOnly)
		if err != nil {
			t.Fatal(err)
		}
		return len(got) == 1
	}
	if save(""); bare() != 1 || public() {
		t.Error("without a text it is on the site or not on the list")
	}
	if save("Dağlar"); bare() != 0 || !public() {
		t.Error("with a text it is not on the site or still on the list")
	}
}
