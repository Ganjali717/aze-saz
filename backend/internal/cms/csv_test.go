package cms_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

func importRows(t *testing.T, svc *cms.Service, p cms.Principal, file string, apply bool) []cms.ImportRow {
	t.Helper()
	rep, err := svc.ImportCSV(context.Background(), p, []byte(file), apply, 0, 1000)
	if err != nil {
		t.Fatal(err)
	}
	return rep.Rows
}

// A preview writes nothing; an import creates drafts, changes only what the
// row says and reports every row.
func TestImportCSV(t *testing.T) {
	ctx := context.Background()
	svc, repo := histEnv(t)
	if _, err := repo.CreateUser(ctx, "nigar@test.az", "", nil, cms.RoleContentEditor); err != nil {
		t.Fatal(err)
	}
	old := ashiq("elesger", "Aşıq Ələsgər")
	old.Fields = json.RawMessage(`{"slug":"elesger","displayName":"Aşıq Ələsgər","bio":"köhnə","period":"XIX əsr"}`)
	if _, err := svc.Save(ctx, admin, old, true); err != nil {
		t.Fatal(err)
	}
	file := "\ufeffkind;id;slug;displayName;title;bio;birthYear;genres;text.original;rights;assignee;tags;workflow\r\n" +
		"ashiq;ashiq-elesger;;;;yeni;1821;qosma | gerayli;;open;NIGAR@test.az;yoxla | bahar;published\r\n" + // update
		"poem;;daglar;;Dağlar;;;;\"Bahar\nfəsli\";open;;;\r\n" + // create, text of two lines
		"ashiq;ashiq-elesger;;;;;;;;;;;\r\n" + // the same item again
		"poem;poem-yox;;;;;;;;;;;\r\n" + // no such item
		"poem;;Pis Slug;;Ad;;;;;;;;\r\n" + // bad slug
		"poem;;x;;Ad;;il;;;;;;\r\n" + // a field of another type
		"image;;x;;Ad;;;;;;;;\r\n" + // unknown type
		"ashiq;;y;Y;;;1821-ci il;;;;;;\r\n" + // not a number
		";;;;;;;;;;;;\r\n" +
		"ashiq;;z;Z;;;;;;;kim@test.az;;\r\n" // unknown editor
	for _, apply := range []bool{false, true} {
		rows := importRows(t, svc, content, file, apply)
		var got []string
		for _, r := range rows {
			got = append(got, r.Status)
		}
		want := []string{"update", "create", "error", "error", "error", "error", "error", "error", "error"}
		if !slices.Equal(got, want) {
			t.Fatalf("apply=%v: %v, want %v\n%+v", apply, got, want, rows)
		}
		if !slices.Equal(rows[0].Changes, []string{"assignee", "bio", "birthYear", "genres", "tags"}) {
			t.Errorf("changes %v", rows[0].Changes)
		}
		if rows[2].Line != 5 || rows[7].Message != "birthYear: a whole number" || rows[5].Message != "birthYear: this type has no such field" {
			t.Errorf("%+v", rows[2:])
		}
		_, err := svc.Get(ctx, admin, domain.KindPoem, "poem-daglar")
		if apply != (err == nil) {
			t.Fatalf("apply=%v: the poem: %v", apply, err)
		}
	}
	d, _ := svc.Get(ctx, admin, domain.KindAshiq, "ashiq-elesger")
	if field(t, d, "bio") != "yeni" || field(t, d, "period") != "XIX əsr" || field(t, d, "birthYear") != 1821.0 || d.Workflow != domain.WfDraft {
		t.Errorf("ashiq %s %s", d.Workflow, d.Fields)
	}
	if d.Work == nil || d.Work.Assignee.Email != "nigar@test.az" || !slices.Equal(d.Work.Tags, []string{"yoxla", "bahar"}) {
		t.Errorf("work %+v", d.Work)
	}
	d, _ = svc.Get(ctx, admin, domain.KindPoem, "poem-daglar")
	text, _ := field(t, d, "text").(map[string]any)
	if text["original"] != "Bahar\nfəsli" || d.Workflow != domain.WfDraft {
		t.Errorf("poem %s", d.Fields)
	}
	if n := strings.Count(strings.Join(repo.Actions(), ","), "items_imported"); n != 1 {
		t.Errorf("%d import entries in the audit", n)
	}
	// Once more: nothing left to change.
	if r := importRows(t, svc, content, strings.Join(strings.SplitAfter(file, "\r\n")[:2], ""), false); r[0].Status != cms.RowSame {
		t.Errorf("again: %+v", r)
	}
	// The archivist may import media only.
	arch := cms.Principal{UserID: "u4", Role: cms.RoleMediaArchivist}
	if r := importRows(t, svc, arch, "kind,slug,title\npoem,a,A\nmedia,b,B\n", false); r[0].Code != "forbidden" || r[1].Status != cms.RowCreate {
		t.Errorf("archivist %+v", r)
	}
	if r := importRows(t, svc, arch, "kind,id,tags\nashiq,ashiq-elesger,x\n", true); r[0].Code != "forbidden" {
		t.Errorf("archivist tags %+v", r)
	}
	for name, bad := range map[string]string{
		"empty": "", "no rows": "kind;slug\n", "column": "kind;slug;evil\npoem;a;b\n", "twice": "kind;slug;SLUG\npoem;a;b\n",
		"no kind": "slug;title\na;A\n", "encoding": "kind;slug\npoem;\xfe\n", "quotes": "kind;slug\npoem;\"a\n",
		"long": "kind;slug\n" + strings.Repeat("poem;a\n", cms.MaxImportRows+1),
	} {
		if _, err := svc.ImportCSV(ctx, admin, []byte(bad), false, 0, 0); !errors.As(err, new(cms.ValidationError)) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

// The header of every type is accepted by the import; a cell is never a
// formula.
func TestExportCSV(t *testing.T) {
	ctx := context.Background()
	svc, repo := histEnv(t)
	for _, k := range append([]domain.Kind{""}, cms.EditableKinds...) {
		var b bytes.Buffer
		if err := svc.ExportCSV(ctx, content, cms.ListParams{Kind: k}, true, &b); err != nil {
			t.Fatal(err)
		}
		if !strings.HasPrefix(b.String(), "\ufeffkind;id;") {
			t.Fatalf("%s: %q", k, b.String())
		}
		if _, err := svc.ImportCSV(ctx, content, append(bytes.Clone(b.Bytes()), "poem;poem-x\r\n"...), false, 0, 0); err != nil {
			t.Errorf("%s: %v", k, err)
		}
	}
	repo.PutItem(cms.ItemDoc{Kind: domain.KindNews, ID: "n", Workflow: domain.WfDraft, Fields: json.RawMessage(`{"id":"n","slug":"n","title":"=HYPERLINK(1)"}`)})
	var b bytes.Buffer
	if err := svc.ExportCSV(ctx, content, cms.ListParams{}, false, &b); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(b.String(), ";'=HYPERLINK(1);") {
		t.Errorf("%q", b.String())
	}
	if !strings.Contains(strings.Join(repo.Actions(), ","), "items_exported") {
		t.Error("the export is not audited")
	}
}
