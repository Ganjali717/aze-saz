package postgres_test

import (
	"context"
	"encoding/csv"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// A file has what the page shows: the filter, the order, the words, every page
// of it, the chosen rows only when asked, and a line in the journal.
func TestExportLists(t *testing.T) {
	svc, repo := cmsService(t)
	svc.SetHistory(repo)
	svc.SetSEOStore(repo)
	svc.SetLibrary(repo)
	svc.SetTranslations(repo)
	svc.SetTeamStore(repo)
	ctx := context.Background()
	uid, err := repo.CreateUser(ctx, "nigar.memmedova@test.az", "$argon2id$x", []byte("x"), cms.RoleSuperAdmin)
	if err != nil {
		t.Fatal(err)
	}
	p := cms.Principal{UserID: uid, Email: "nigar.memmedova@test.az", Role: cms.RoleSuperAdmin}
	for i := range 230 {
		if err := repo.Save(ctx, cms.ItemDoc{Kind: domain.KindNews, ID: fmt.Sprintf("n-%03d", i), Workflow: domain.WfDraft, UpdatedAt: time.Date(2026, 12, 1, 20, 30, 0, 0, time.UTC),
			Editorial: cms.EditorialDoc{SourceStatus: domain.SrcOral, Rights: domain.RightsUnknown}, Fields: fmt.Appendf(nil, `{"id":"n-%03d","slug":"n-%03d","title":"Xəbər %03d","lead":"x"}`, i, i, i)}, true); err != nil {
			t.Fatal(err)
		}
	}
	file := func(in cms.ExportRequest) [][]string {
		t.Helper()
		in.Format = "csv"
		f, err := svc.Export(ctx, p, in)
		if err != nil {
			t.Fatalf("%+v: %v", in, err)
		}
		rows, err := csv.NewReader(strings.NewReader(strings.TrimPrefix(string(f.Data), "\ufeff"))).ReadAll()
		if err != nil {
			t.Fatal(err)
		}
		if f.Rows != len(rows)-1 {
			t.Errorf("%s: says %d rows, has %d", in.List, f.Rows, len(rows)-1)
		}
		return rows
	}
	rows := file(cms.ExportRequest{List: "material", Filter: "kind=news&workflow=draft&q=xəbər&sort=title"})
	if len(rows) != 231 {
		t.Fatalf("%d rows of 230", len(rows)-1)
	}
	if got := strings.Join(rows[0], "|"); got != "Material|Ünvan|Növ|Status|Doluluq, %|Məsul|Etiket|Dəyişib" {
		t.Errorf("header %s", got)
	}
	// 20:30 in London is after midnight in Baku.
	if r := rows[1]; r[0] != "Xəbər 000" || r[2] != "Xəbər" || r[3] != "Qaralama" || r[7] != "2026-12-02 00:30" {
		t.Errorf("first row %v", r)
	}
	if rows[230][0] != "Xəbər 229" {
		t.Errorf("last row %v", rows[230])
	}
	if rows = file(cms.ExportRequest{List: "material", Filter: "kind=news", Only: []string{"news/n-007", "news/n-150", "ashiq/n-007"}}); len(rows) != 3 {
		t.Errorf("chosen: %v", rows)
	}
	if rows = file(cms.ExportRequest{List: "material", Only: []string{}}); len(rows) != 1 {
		t.Errorf("nothing chosen: %d rows", len(rows)-1)
	}

	if _, err := repo.AddRedirect(ctx, cms.Redirect{From: "/kohne", To: "/yeni", ActorEmail: p.Email}); err != nil {
		t.Fatal(err)
	}
	if rows = file(cms.ExportRequest{List: "yonlendirme"}); len(rows) != 2 || rows[1][0] != "/kohne" || rows[1][3] != "Nigar M." {
		t.Errorf("redirects: %v", rows)
	}
	if rows = file(cms.ExportRequest{List: "komanda"}); len(rows) != 2 || rows[1][1] != p.Email || rows[1][2] != "Baş administrator" || rows[1][3] != "Aktiv" {
		t.Errorf("team: %v", rows)
	}
	for _, list := range []string{"zibil", "media", "muraciet", "tercume"} {
		file(cms.ExportRequest{List: list})
	}
	// The files made above are in the journal, and the journal is a list too.
	rows = file(cms.ExportRequest{List: "audit", Filter: "actor=nigar.memmedova@test.az"})
	if len(rows) < 9 || rows[1][2] != "Siyahı ixrac olundu" || rows[1][1] != "Nigar M." {
		t.Errorf("journal: %v", rows)
	}
	page, err := svc.AuditLog(ctx, p, cms.AuditFilter{}, cms.Paging{Page: 1, Size: 100})
	if err != nil {
		t.Fatal(err)
	}
	first := page.Items[len(page.Items)-1]
	if first.Action != "list_exported" || fmt.Sprint(first.Diff["rows"]) != "230" || first.Diff["list"] != "materiallar" || !strings.Contains(fmt.Sprint(first.Diff["filter"]), "Status: Qaralama") {
		t.Errorf("entry %+v", first)
	}
}
