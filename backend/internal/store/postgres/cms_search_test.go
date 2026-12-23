package postgres_test

import (
	"context"
	"fmt"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// The command palette on PostgreSQL: Azerbaijani letters do not matter, the
// exact name comes first even among many materials that mention it, % and _
// are ordinary characters.
func TestCMSSearch(t *testing.T) {
	svc, repo := cmsService(t)
	ctx := context.Background()
	add := func(kind domain.Kind, id, fields string) {
		t.Helper()
		ed := cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsUnknown, SourceIDs: []string{}}
		if err := repo.Save(ctx, cms.ItemDoc{Kind: kind, ID: id, Workflow: domain.WfDraft, Editorial: ed, Fields: []byte(fields)}, true); err != nil {
			t.Fatalf("%s: %v", id, err)
		}
	}
	// The fixture has the ashiq (a-elesger); 60 news items mention him.
	for i := range 60 {
		add(domain.KindNews, fmt.Sprintf("n-%d", i), fmt.Sprintf(`{"id":"n-%d","slug":"n-%d","title":"%d: Aşıq Ələsgər","lead":"x"}`, i, i, i))
	}
	p := cms.Principal{UserID: "00000000-0000-0000-0000-000000000001", Role: cms.RoleContentEditor}
	first := func(q string) string {
		t.Helper()
		hits, err := svc.Search(ctx, p, q, 8)
		if err != nil {
			t.Fatal(err)
		}
		if len(hits) == 0 {
			return ""
		}
		return hits[0].ID
	}
	for _, q := range []string{"Ələsgər", "elesger", "ƏLƏSGƏR", "aşıq ələsgər", "ələs"} {
		if got := first(q); got != "a-elesger" {
			t.Errorf("%q finds %q first", q, got)
		}
	}
	for _, q := range []string{"%", "_", `\`, "el_sger", "yoxdur belə"} {
		if got := first(q); got != "" {
			t.Errorf("%q finds %q", q, got)
		}
	}
	// The list of materials folds its filter the same way.
	page, err := svc.List(ctx, p, cms.ListParams{Kind: domain.KindAshiq, Text: "ƏLƏSGƏR aşıq"})
	if err != nil || len(page.Items) != 1 || page.Items[0].ID != "a-elesger" {
		t.Errorf("list: %v %+v", err, page.Items)
	}
}
