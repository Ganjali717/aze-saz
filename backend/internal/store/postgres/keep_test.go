package postgres_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/research"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
	"github.com/Ganjali717/aze-saz/backend/internal/store/storetest"
)

// TestImportKeepsEditorChanges: the research import creates what is missing,
// updates only items no editor touched, never changes a stored workflow,
// skips edited items (reporting the differing fields) and does not recreate
// deleted ones (EM 22.12).
func TestImportKeepsEditorChanges(t *testing.T) {
	ctx := context.Background()
	pool := fresh(t, storetest.Fixture())
	look := postgres.Lookup{Pool: pool}
	now := time.Now().UTC()
	ashiq := func(id, name string, wf domain.Workflow) domain.Ashiq {
		return domain.Ashiq{Editorial: domain.Editorial{Workflow: wf, SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, UpdatedAt: now},
			ID: id, Slug: strings.TrimPrefix(id, "ashiq-"), DisplayName: name, Name: name, Role: domain.RoleIfaci, Genres: []string{}, AltNames: []string{}}
	}
	first := store.Dataset{Ashiqs: []domain.Ashiq{
		ashiq("ashiq-untouched", "Birinci", domain.WfDraft),
		ashiq("ashiq-published", "İkinci", domain.WfDraft),
		ashiq("ashiq-edited", "Üçüncü", domain.WfDraft),
		ashiq("ashiq-deleted", "Dördüncü", domain.WfDraft),
	}}
	if _, err := postgres.Import(ctx, pool, first); err != nil {
		t.Fatal(err)
	}
	c := postgres.NewCMS(pool)
	// An editor publishes one item (workflow change, without a version here
	// on purpose: the stored workflow must survive anyway), edits another
	// and deletes a third.
	if err := c.SetWorkflow(ctx, domain.KindAshiq, "ashiq-published", domain.WfPublished, now); err != nil {
		t.Fatal(err)
	}
	if _, err := c.AddVersion(ctx, cms.ItemDoc{Kind: domain.KindAshiq, ID: "ashiq-edited", Fields: []byte(`{}`)}, "item_updated", "editor@example.org", now); err != nil {
		t.Fatal(err)
	}
	if err := c.PutTrash(ctx, cms.TrashEntry{Kind: domain.KindAshiq, ID: "ashiq-deleted", Title: "Dördüncü", ActorEmail: "editor@example.org", DeletedAt: now,
		Doc: &cms.ItemDoc{Kind: domain.KindAshiq, ID: "ashiq-deleted", Fields: []byte(`{}`)}}); err != nil {
		t.Fatal(err)
	}
	if err := c.Delete(ctx, domain.KindAshiq, "ashiq-deleted"); err != nil {
		t.Fatal(err)
	}

	// The next research version renames everyone and adds a new ashiq.
	second := store.Dataset{Ashiqs: []domain.Ashiq{
		ashiq("ashiq-untouched", "Birinci (yeni)", domain.WfDraft),
		ashiq("ashiq-published", "İkinci (yeni)", domain.WfDraft),
		ashiq("ashiq-edited", "Üçüncü (yeni)", domain.WfDraft),
		ashiq("ashiq-deleted", "Dördüncü (yeni)", domain.WfDraft),
		ashiq("ashiq-new", "Beşinci", domain.WfDraft),
	}}
	kept, err := research.KeepEditorChanges(ctx, &second, look)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := postgres.Import(ctx, pool, second); err != nil {
		t.Fatal(err)
	}
	got := map[string]domain.Ashiq{}
	all, err := postgres.New(pool).Ashiqs().ByIDs(ctx, []string{"ashiq-untouched", "ashiq-published", "ashiq-edited", "ashiq-deleted", "ashiq-new"}, store.AllStates)
	if err != nil {
		t.Fatal(err)
	}
	for _, a := range all {
		got[a.ID] = a
	}
	if a := got["ashiq-untouched"]; a.DisplayName != "Birinci (yeni)" || a.Workflow != domain.WfDraft {
		t.Errorf("untouched: %s %s", a.DisplayName, a.Workflow)
	}
	if a := got["ashiq-published"]; a.Workflow != domain.WfPublished {
		t.Errorf("workflow changed by the import: %s", a.Workflow)
	}
	if a := got["ashiq-edited"]; a.DisplayName != "Üçüncü" {
		t.Errorf("edited item overwritten: %s", a.DisplayName)
	}
	if _, ok := got["ashiq-deleted"]; ok {
		t.Error("deleted item recreated")
	}
	if a, ok := got["ashiq-new"]; !ok || a.Workflow != domain.WfDraft {
		t.Errorf("new item: %v %s", ok, a.Workflow)
	}
	var report []string
	for _, k := range kept {
		report = append(report, k.String())
	}
	joined := strings.Join(report, "\n")
	if len(kept) != 2 || !strings.Contains(joined, "ashiq/ashiq-edited: changed by an editor, research version differs: displayName, name") ||
		!strings.Contains(joined, "ashiq/ashiq-deleted: deleted by an editor") {
		t.Fatalf("report:\n%s", joined)
	}
}

// QA #223: earlier imports made poems of section headings. The next import
// hides them, but not one that people have worked on.
func TestHeadingsAreHidden(t *testing.T) {
	ctx := context.Background()
	pool := fresh(t, storetest.Fixture())
	now := time.Now().UTC()
	poem := func(id string, wf domain.Workflow) domain.Poem {
		return domain.Poem{Editorial: domain.Editorial{Workflow: wf, SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, UpdatedAt: now},
			ID: id, Slug: id, Title: id, SortKey: id, Genre: "tecnis", Chapters: []string{}, Text: domain.PoemText{Published: &id, Variants: []domain.PoemVariant{}}}
	}
	if _, err := postgres.Import(ctx, pool, store.Dataset{Poems: []domain.Poem{poem("poem-h1", domain.WfDraft), poem("poem-h2", domain.WfDraft), poem("poem-pub", domain.WfPublished), poem("poem-real", domain.WfDraft)}}); err != nil {
		t.Fatal(err)
	}
	if _, err := postgres.NewCMS(pool).AddVersion(ctx, cms.ItemDoc{Kind: domain.KindPoem, ID: "poem-h2", Fields: []byte(`{}`)}, "item_updated", "editor@example.org", now); err != nil {
		t.Fatal(err)
	}
	look := postgres.Lookup{Pool: pool}
	ids := []string{"poem-h1", "poem-h2", "poem-pub", "poem-never-there"}
	for i, want := range []int{1, 0} {
		if n, err := look.HidePoems(ctx, ids); err != nil || n != want {
			t.Fatalf("run %d: %d %v", i, n, err)
		}
	}
	seen, err := store.WithPreview(postgres.New(pool)).Poems().ByIDs(ctx, append(ids, "poem-real"), store.PublicOnly)
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]bool{}
	for _, p := range seen {
		got[p.ID] = true
	}
	if got["poem-h1"] || !got["poem-h2"] || !got["poem-pub"] || !got["poem-real"] {
		t.Errorf("shown: %v", got)
	}
}
