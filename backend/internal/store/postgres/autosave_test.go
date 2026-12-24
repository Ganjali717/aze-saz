package postgres_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"sync"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
)

// Two editors with the same item: the second save is refused and changes
// nothing; the relations travel in the same request; autosaves in a row are
// one version, each with its audit entry; a published item has no autosave.
func TestSaveOverNewerState(t *testing.T) {
	svc, repo := cmsService(t)
	svc.SetHistory(repo)
	ctx := context.Background()
	user := func(email string) cms.Principal {
		id, err := repo.CreateUser(ctx, email, "$argon2id$x", []byte("x"), cms.RoleSuperAdmin)
		if err != nil {
			t.Fatal(err)
		}
		return cms.Principal{UserID: id, Email: email, Role: cms.RoleSuperAdmin}
	}
	a, b := user("a@test.az"), user("b@test.az")
	ed := cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, SourceIDs: []string{"src-1"}}
	fields := func(title string) []byte {
		return []byte(fmt.Sprintf(`{"slug":"x","displayName":%q,"role":"ustad"}`, title))
	}
	doc, err := svc.Save(ctx, a, cms.ItemDoc{Kind: domain.KindAshiq, Editorial: ed, Fields: fields("Bir")}, true)
	if err != nil || doc.Rev == 0 {
		t.Fatalf("%v rev %d", err, doc.Rev)
	}
	save := func(p cms.Principal, rev int64, title string, auto bool, rels *[]domain.Relation) (cms.ItemDoc, error) {
		return svc.SaveItem(ctx, p, cms.SaveInput{Doc: cms.ItemDoc{Kind: doc.Kind, ID: doc.ID, Editorial: ed, Fields: fields(title), Rev: rev}, Relations: rels, Auto: auto})
	}
	poem, err := svc.Save(ctx, a, cms.ItemDoc{Kind: domain.KindPoem, Editorial: ed, Fields: []byte(`{"slug":"p","title":"P"}`)}, true)
	if err != nil {
		t.Fatal(err)
	}
	rels := []domain.Relation{{Type: domain.RelAuthorOf, To: domain.Ref{Kind: domain.KindPoem, ID: poem.ID}}}
	mine, err := save(a, doc.Rev, "A", false, &rels)
	if err != nil || len(mine.Relations) != 1 || mine.Rev <= doc.Rev {
		t.Fatalf("first save: %v %+v", err, mine)
	}
	if _, err := save(b, doc.Rev, "B", false, &[]domain.Relation{}); !errors.Is(err, cms.ErrStale) {
		t.Fatalf("save over a newer state: %v", err)
	}
	cur, _ := svc.Get(ctx, a, doc.Kind, doc.ID)
	if cms.TitleOf(cur) != "A" || cur.Rev != mine.Rev || len(cur.Relations) != 1 {
		t.Fatalf("the refused save left something: %+v", cur)
	}
	// Moving the stage makes a new state too.
	moved, err := svc.Transition(ctx, a, doc.Kind, doc.ID, domain.WfInEdit)
	if err != nil || moved.Rev <= cur.Rev {
		t.Fatalf("stage: %v %d", err, moved.Rev)
	}

	// Ten saves at once from one state: exactly one passes.
	var wg sync.WaitGroup
	errs := make([]error, 10)
	for i := range errs {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, errs[i] = save(b, moved.Rev, fmt.Sprint("R", i), false, nil)
		}()
	}
	wg.Wait()
	passed := 0
	for _, err := range errs {
		if err == nil {
			passed++
		} else if !errors.Is(err, cms.ErrStale) {
			t.Error(err)
		}
	}
	if passed != 1 {
		t.Errorf("%d of 10 saves passed", passed)
	}

	before, _ := svc.Versions(ctx, a, doc.Kind, doc.ID)
	cur, _ = svc.Get(ctx, a, doc.Kind, doc.ID)
	for i := range 3 {
		if cur, err = save(a, cur.Rev, fmt.Sprint("Avto ", i), true, nil); err != nil {
			t.Fatal(err)
		}
	}
	after, _ := svc.Versions(ctx, a, doc.Kind, doc.ID)
	if len(after) != len(before)+1 || after[0].Action != "item_autosaved" {
		t.Fatalf("autosaves made %d versions", len(after)-len(before))
	}
	if v, err := svc.Version(ctx, a, doc.Kind, doc.ID, after[0].N); err != nil || cms.TitleOf(*v.Version.Doc) != "Avto 2" {
		t.Errorf("the version is not the last autosave: %v", err)
	}
	if cur, err = save(b, cur.Rev, "Avto B", true, nil); err != nil {
		t.Fatal(err)
	}
	if vs, _ := svc.Versions(ctx, a, doc.Kind, doc.ID); len(vs) != len(after)+1 {
		t.Error("another editor's autosave went into the same version")
	}
	log, err := repo.ListAudit(ctx, cms.AuditFilter{Kind: "ashiq", ID: doc.ID}, cms.Paging{Page: 1, Size: 100})
	autos := 0
	for _, e := range log {
		if e.Action == "item_autosaved" {
			autos++
		}
	}
	if err != nil || autos != 4 {
		t.Errorf("%d audit entries for 4 autosaves, %v", autos, err)
	}

	for _, to := range []domain.Workflow{domain.WfInReview, domain.WfApproved, domain.WfPublished} {
		if cur, err = svc.Transition(ctx, a, doc.Kind, doc.ID, to); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := save(a, cur.Rev, "Yarımçıq", true, nil); err == nil || !strings.HasPrefix(err.Error(), "autosave:") {
		t.Errorf("autosave changed the public page: %v", err)
	}
	if _, err := save(a, cur.Rev, "Düzəliş", false, nil); err != nil {
		t.Errorf("a save by hand: %v", err)
	}
}

// A formatted text goes the whole way: CMS → database → public detail page
// with its media and sources; lists stay without it; CSV text replaces it.
func TestRichTextRoundTrip(t *testing.T) {
	svc, repo := cmsService(t)
	ctx := context.Background()
	uid, err := repo.CreateUser(ctx, "a@test.az", "$argon2id$x", []byte("x"), cms.RoleSuperAdmin)
	if err != nil {
		t.Fatal(err)
	}
	p := cms.Principal{UserID: uid, Email: "a@test.az", Role: cms.RoleSuperAdmin}
	ed := cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, SourceIDs: []string{"src-1"}}
	doc, err := svc.Save(ctx, p, cms.ItemDoc{Kind: domain.KindNews, Editorial: ed, Fields: []byte(`{"slug":"rich","title":"R","date":"2026-12-23","body":"x",
		"rich":{"body":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Qalın","marks":[{"type":"bold"}]}]}]}}}`)}, true)
	if err != nil || !strings.Contains(string(doc.Fields), `"bold"`) {
		t.Fatalf("%v %s", err, doc.Fields)
	}
	for _, to := range []domain.Workflow{domain.WfInEdit, domain.WfInReview, domain.WfApproved, domain.WfPublished} {
		if doc, err = svc.Transition(ctx, p, doc.Kind, doc.ID, to); err != nil {
			t.Fatal(err)
		}
	}
	cat := service.NewCatalog(postgres.New(repo.Pool()))
	n, err := cat.NewsItem(ctx, "rich")
	if err != nil || n.Body == nil || *n.Body != "Qalın" || !strings.Contains(string(n.Rich["body"]), "bold") {
		t.Fatalf("public page: %v %+v", err, n)
	}
	list, err := cat.News(ctx, service.ListParams{})
	raw, _ := json.Marshal(list)
	if err != nil || strings.Contains(string(raw), "bold") {
		t.Errorf("the list carries the document: %v", err)
	}
	// In this order: the second row changes what the first one compares with.
	for _, tc := range [][2]string{{"Qalın", cms.RowSame}, {"Yeni", cms.RowUpdate}} {
		text, want := tc[0], tc[1]
		rep, err := svc.ImportCSV(ctx, p, []byte("kind;id;slug;body\nnews;"+doc.ID+";rich;"+text+"\n"), text == "Yeni", 0, 10)
		if err != nil || len(rep.Rows) != 1 || rep.Rows[0].Status != want {
			t.Fatalf("import of %q: %v %+v", text, err, rep.Rows)
		}
	}
	if doc, err = svc.Get(ctx, p, doc.Kind, doc.ID); err != nil || strings.Contains(string(doc.Fields), "bold") || !strings.Contains(string(doc.Fields), "Yeni") {
		t.Errorf("after CSV: %v %s", err, doc.Fields)
	}
}

// The editor's preview gets a draft as its public page would show it; for
// visitors the draft does not exist, and neither do drafts linked to it.
func TestPreview(t *testing.T) {
	svc, repo := cmsService(t)
	ctx := context.Background()
	uid, err := repo.CreateUser(ctx, "a@test.az", "$argon2id$x", []byte("x"), cms.RoleSuperAdmin)
	if err != nil {
		t.Fatal(err)
	}
	p := cms.Principal{UserID: uid, Email: "a@test.az", Role: cms.RoleSuperAdmin}
	ed := cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, SourceIDs: []string{}}
	for kind, f := range map[domain.Kind]string{
		domain.KindAshiq: `"displayName":"Aşıq D","role":"ustad"`, domain.KindHava: `"name":"D"`, domain.KindPoem: `"title":"D"`, domain.KindPublication: `"title":"D"`,
		domain.KindMedia: `"title":"D","kind":"audio"`, domain.KindPlace: `"name":"D","level":"kend"`, domain.KindArchive: `"title":"D"`, domain.KindLesson: `"title":"D"`,
		domain.KindNews: `"title":"D"`, domain.KindPage: `"title":"D","section":"haqqinda"`, domain.KindInstrument: `"name":"D"`,
	} {
		if _, err := svc.Save(ctx, p, cms.ItemDoc{Kind: kind, Editorial: ed, Fields: []byte(`{"slug":"pre-d",` + f + `}`)}, true); err != nil {
			t.Fatalf("%s: %v", kind, err)
		}
		cat := service.NewCatalog(postgres.New(repo.Pool()))
		v, err := cat.Preview(ctx, kind, "pre-d")
		raw, _ := json.Marshal(v)
		if err != nil || !strings.Contains(string(raw), `"slug":"pre-d"`) {
			t.Errorf("%s: %v %s", kind, err, raw)
		}
	}
	cat := service.NewCatalog(postgres.New(repo.Pool()))
	if _, err := cat.Ashiq(ctx, "pre-d"); !errors.Is(err, service.ErrNotFound) {
		t.Errorf("the draft is public: %v", err)
	}
	rels := []domain.Relation{{Type: domain.RelAuthorOf, To: domain.Ref{Kind: domain.KindPoem, ID: "poem-pre-d"}}}
	if _, err := svc.SetRelations(ctx, p, domain.KindAshiq, "ashiq-pre-d", rels); err != nil {
		t.Fatal(err)
	}
	v, err := cat.Preview(ctx, domain.KindAshiq, "pre-d")
	if d, ok := v.(service.AshiqDetail); err != nil || !ok || d.Counts.Poems != 0 {
		t.Errorf("a linked draft is counted: %v %+v", err, v)
	}
	if _, err := cat.Preview(ctx, domain.KindGlossary, "x"); !errors.Is(err, service.ErrNotFound) {
		t.Errorf("a kind without a page: %v", err)
	}
}
