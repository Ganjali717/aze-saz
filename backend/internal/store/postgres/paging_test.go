package postgres_test

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

var first = cms.Paging{Page: 1, Size: cms.DefaultPageSize}

// walk reads a list page by page: every row once, the total the same on each
// page, nothing after the last.
func walk(t *testing.T, name string, want int, get func(cms.Paging) (ids []string, total int, err error)) {
	t.Helper()
	seen := map[string]bool{}
	pages := (want + 99) / 100
	for n := 1; n <= pages+1; n++ {
		ids, total, err := get(cms.Paging{Page: n, Size: 100})
		if err != nil {
			t.Fatalf("%s, page %d: %v", name, n, err)
		}
		if total != want {
			t.Errorf("%s, page %d: total %d, want %d", name, n, total, want)
		}
		if n > pages && len(ids) != 0 {
			t.Errorf("%s: %d rows after the end", name, len(ids))
		}
		for _, id := range ids {
			if seen[id] {
				t.Errorf("%s: %s twice", name, id)
			}
			seen[id] = true
		}
	}
	if len(seen) != want {
		t.Errorf("%s: %d rows seen of %d", name, len(seen), want)
	}
}

func idsOf[T any](items []T, id func(T) string) []string {
	out := make([]string, len(items))
	for i, x := range items {
		out[i] = id(x)
	}
	return out
}

// Every office list is read by pages, with a total that follows the filter.
// The trash used to end at 500 rows and the inbox at 200.
func TestOfficePages(t *testing.T) {
	svc, repo := cmsService(t)
	svc.SetHistory(repo)
	svc.SetSEOStore(repo)
	svc.SetLibrary(repo)
	svc.SetTranslations(repo)
	ctx := context.Background()
	uid, err := repo.CreateUser(ctx, "nigar@test.az", "$argon2id$x", []byte("x"), cms.RoleSuperAdmin)
	if err != nil {
		t.Fatal(err)
	}
	p := cms.Principal{UserID: uid, Email: "nigar@test.az", Role: cms.RoleSuperAdmin}
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	at := time.Now().UTC().Truncate(time.Second)
	for i := range 230 {
		id := fmt.Sprintf("p-%03d", i)
		must(repo.Save(ctx, cms.ItemDoc{Kind: domain.KindNews, ID: id, Workflow: domain.WfDraft, UpdatedAt: at,
			Editorial: cms.EditorialDoc{SourceStatus: domain.SrcOral, Rights: domain.RightsUnknown}, Fields: fmt.Appendf(nil, `{"id":%q,"slug":%q,"title":"Səhifə","lead":"x"}`, id, id)}, true))
	}
	for i := range 120 {
		id := fmt.Sprintf("m-%03d", i)
		must(repo.Save(ctx, cms.ItemDoc{Kind: domain.KindMedia, ID: id, Workflow: domain.WfDraft, UpdatedAt: at,
			Editorial: cms.EditorialDoc{SourceStatus: domain.SrcOral, Rights: domain.RightsUnknown}, Fields: fmt.Appendf(nil, `{"id":%q,"slug":%q,"title":"Vərəq","kind":"image","type":"diger"}`, id, id)}, true))
	}

	items := func(lp cms.ListParams) func(cms.Paging) ([]string, int, error) {
		return func(pg cms.Paging) ([]string, int, error) {
			lp.Limit, lp.Offset = pg.Size, pg.Offset()
			page, err := svc.List(ctx, p, lp)
			return idsOf(page.Items, func(x cms.ItemSummary) string { return string(x.Kind) + x.ID }), page.Counts[lp.Kind], err
		}
	}
	walk(t, "materials", 230, items(cms.ListParams{Kind: domain.KindNews, Text: "səhifə"}))
	walk(t, "materials by title", 230, items(cms.ListParams{Kind: domain.KindNews, Text: "səhifə", ByTitle: true}))

	walk(t, "library", 120, func(pg cms.Paging) ([]string, int, error) {
		l, err := svc.ListLibrary(ctx, p, cms.LibraryQuery{Kind: domain.MediaImage, Text: "vərəq"}, pg)
		return idsOf(l.Items, func(x cms.LibraryItem) string { return x.ID }), l.Total, err
	})
	before, err := svc.ListTranslations(ctx, p, domain.KindNews, "none", first)
	must(err)
	walk(t, "translations", before.Counts.Total, func(pg cms.Paging) ([]string, int, error) {
		l, err := svc.ListTranslations(ctx, p, domain.KindNews, "none", pg)
		return idsOf(l.Items, func(x cms.TranslationRow) string { return x.ID }), l.Total, err
	})
	if l, err := svc.ListTranslations(ctx, p, domain.KindNews, cms.TrReady, first); err != nil || l.Total != 0 || l.Counts.Total != before.Counts.Total {
		t.Errorf("the total must follow the state, the bars must not: %+v %v", l, err)
	}

	for i := range 205 {
		_, err := repo.AddSubmission(ctx, cms.Submission{Form: cms.FormContact, Name: "N", Email: "n@test.az", Message: fmt.Sprint(i), Consent: true})
		must(err)
	}
	subs := func(status string) func(cms.Paging) ([]string, int, error) {
		return func(pg cms.Paging) ([]string, int, error) {
			l, err := svc.Submissions(ctx, p, cms.FormContact, status, pg)
			if l.Fresh < 205 {
				t.Errorf("fresh %d", l.Fresh)
			}
			return idsOf(l.Items, func(x cms.Submission) string { return x.ID }), l.Total, err
		}
	}
	walk(t, "inbox", 205, subs("yeni"))
	walk(t, "inbox, refused", 0, subs("redd"))

	for i := range 510 {
		id := fmt.Sprintf("t-%03d", i)
		must(repo.PutTrash(ctx, cms.TrashEntry{Kind: domain.KindNews, ID: id, Title: id, ActorEmail: p.Email, DeletedAt: at, Doc: &cms.ItemDoc{Kind: domain.KindNews, ID: id, Fields: []byte(`{}`)}}))
	}
	trash := func(pg cms.Paging) ([]string, int, error) {
		l, err := svc.Trash(ctx, p, pg)
		return idsOf(l.Items, func(x cms.TrashEntry) string { return x.ID }), l.Total, err
	}
	walk(t, "trash", 510, trash)
	// The oldest is behind 510 newer ones and still goes after its 30 days.
	must(repo.PutTrash(ctx, cms.TrashEntry{Kind: domain.KindNews, ID: "t-old", Title: "old", ActorEmail: p.Email, DeletedAt: at.Add(-cms.TrashTTL - time.Hour), Doc: &cms.ItemDoc{Kind: domain.KindNews, ID: "t-old", Fields: []byte(`{}`)}}))
	if n, err := svc.CleanupTrash(ctx); err != nil || n != 1 {
		t.Errorf("cleanup: %d %v", n, err)
	}
	walk(t, "trash after the cleanup", 510, trash)

	for i := range 130 {
		_, err := repo.AddRedirect(ctx, cms.Redirect{From: fmt.Sprintf("/k-%d", i), To: "/", ActorEmail: p.Email, CreatedAt: at})
		must(err)
	}
	walk(t, "redirects", 130, func(pg cms.Paging) ([]string, int, error) {
		l, err := svc.Redirects(ctx, p, pg)
		return idsOf(l.Items, func(x cms.Redirect) string { return x.From }), l.Total, err
	})

	for i := range 140 {
		must(repo.Audit(ctx, cms.AuditEntry{ActorEmail: "a@test.az", Action: "item_saved", EntityKind: "news", EntityID: fmt.Sprint(i % 2)}))
	}
	audit := func(f cms.AuditFilter) func(cms.Paging) ([]string, int, error) {
		return func(pg cms.Paging) ([]string, int, error) {
			l, err := svc.AuditLog(ctx, p, f, pg)
			return idsOf(l.Items, func(x cms.AuditEntry) string { return fmt.Sprint(x.ID) }), l.Total, err
		}
	}
	walk(t, "audit", 140, audit(cms.AuditFilter{Actor: "a@test.az"}))
	walk(t, "audit of an item", 70, audit(cms.AuditFilter{Kind: "news", ID: "1"}))

	if u, err := svc.Users(ctx, p, cms.Paging{Page: 1, Size: 1}); err != nil || len(u.Items) != 1 || u.Total < 1 {
		t.Errorf("users: %+v %v", u, err)
	}
	if u, err := svc.Users(ctx, p, cms.Paging{Page: 99, Size: 50}); err != nil || u.Items == nil || len(u.Items) != 0 || u.Total < 1 {
		t.Errorf("users after the end: %+v %v", u, err)
	}

	// An action on all of the filter: the set is fixed at the first request,
	// though the change itself takes the items out of the filter.
	f := "kind=news&workflow=draft&q=s%C9%99hif%C9%99"
	res, err := svc.Bulk(ctx, p, cms.BulkRequest{Filter: &f, Action: cms.BulkWorkflow, To: domain.WfInEdit})
	must(err)
	if len(res.Done) != cms.MaxBulk || len(res.Rest) != 30 || !res.Undo {
		t.Fatalf("done %d, rest %d, undo %v, failed %+v", len(res.Done), len(res.Rest), res.Undo, res.Failed)
	}
	last, err := svc.Bulk(ctx, p, cms.BulkRequest{Refs: res.Rest, Action: cms.BulkWorkflow, To: domain.WfInEdit})
	must(err)
	if len(last.Done) != 30 || last.Rest != nil {
		t.Errorf("the rest: %+v", last)
	}
	walk(t, "nothing left under the filter", 0, items(cms.ListParams{Kind: domain.KindNews, Workflow: domain.WfDraft, Text: "səhifə"}))
	if res, err := svc.Bulk(ctx, p, cms.BulkRequest{Filter: &f, Action: cms.BulkTrash}); err != nil || len(res.Done) != 0 {
		t.Errorf("an empty filter changes nothing: %+v %v", res, err)
	}

	dir, err := svc.AddFolder(ctx, p, "Vərəqlər")
	must(err)
	lib := "kind=image&q=v%C9%99r%C9%99q"
	must(svc.MoveToFolder(ctx, p, nil, &lib, &dir.ID))
	if l, err := svc.ListLibrary(ctx, p, cms.LibraryQuery{Folder: dir.ID}, first); err != nil || l.Total != 120 {
		t.Errorf("moved: %d %v", l.Total, err)
	}
	in := "folder=" + dir.ID
	if res, err := svc.Bulk(ctx, p, cms.BulkRequest{Library: &in, Action: cms.BulkTrash}); err != nil || len(res.Done) != 120 {
		t.Errorf("trashed: %d %v", len(res.Done), err)
	}

	bad := "kind=nonsense"
	for name, req := range map[string]cms.BulkRequest{
		"both":             {Refs: res.Rest[:1], Filter: &f, Action: cms.BulkTrash},
		"two filters":      {Filter: &f, Library: &lib, Action: cms.BulkTrash},
		"restore":          {Filter: &f, Action: cms.BulkRestore},
		"an unknown kind":  {Filter: &bad, Action: cms.BulkTrash},
		"the library, too": {Library: &bad, Action: cms.BulkTrash},
	} {
		if _, err := svc.Bulk(ctx, p, req); !errors.As(err, new(cms.ValidationError)) {
			t.Errorf("%s: %v", name, err)
		}
	}
	// A role without the right gets nothing by asking for all.
	editor := cms.Principal{UserID: uid, Email: p.Email, Role: cms.RoleContentEditor}
	if _, err := svc.Bulk(ctx, editor, cms.BulkRequest{Filter: &f, Action: cms.BulkTrash}); !errors.Is(err, cms.ErrForbidden) {
		t.Errorf("an editor's trash of all: %v", err)
	}
}
