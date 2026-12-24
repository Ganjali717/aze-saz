package postgres_test

import (
	"context"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// The board: stages, the hour an item came to its stage, late ones, open
// comments, who may move what, and what was published this week.
func TestBoard(t *testing.T) {
	svc, repo := cmsService(t)
	svc.SetHistory(repo)
	svc.SetTeamwork(repo)
	ctx := context.Background()
	uid, err := repo.CreateUser(ctx, "nigar@test.az", "$argon2id$x", []byte("x"), cms.RoleSuperAdmin)
	if err != nil {
		t.Fatal(err)
	}
	p := cms.Principal{UserID: uid, Email: "nigar@test.az", Role: cms.RoleSuperAdmin}
	for _, id := range []string{"b-1", "b-2"} {
		if err := repo.Save(ctx, cms.ItemDoc{Kind: domain.KindGlossary, ID: id, Workflow: domain.WfDraft, UpdatedAt: time.Now(),
			Editorial: cms.EditorialDoc{SourceStatus: domain.SrcConfirmed, Rights: domain.RightsOpen}, Fields: []byte(`{"id":"` + id + `","slug":"` + id + `","term":"Termin","definition":"x"}`)}, true); err != nil {
			t.Fatal(err)
		}
	}
	board := func(p cms.Principal, mine, late bool) map[domain.Workflow]cms.BoardColumn {
		t.Helper()
		b, err := svc.Board(ctx, p, mine, late)
		if err != nil {
			t.Fatal(err)
		}
		out := map[domain.Workflow]cms.BoardColumn{}
		for _, c := range b.Columns {
			out[c.Workflow] = c
		}
		return out
	}
	card := func(c cms.BoardColumn, id string) *cms.BoardCard {
		for i := range c.Items {
			if c.Items[i].ID == id {
				return &c.Items[i]
			}
		}
		return nil
	}
	drafts := board(p, false, false)[domain.WfDraft].Total
	for _, to := range []domain.Workflow{domain.WfInEdit, domain.WfInReview} {
		if _, err := svc.Transition(ctx, p, domain.KindGlossary, "b-1", to); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := svc.AddComment(ctx, p, domain.Ref{Kind: domain.KindGlossary, ID: "b-1"}, cms.Comment{Body: "Mənbə?"}); err != nil {
		t.Fatal(err)
	}
	got := board(p, false, false)
	if got[domain.WfDraft].Total != drafts-1 {
		t.Errorf("drafts %d, were %d", got[domain.WfDraft].Total, drafts)
	}
	c := card(got[domain.WfInReview], "b-1")
	if c == nil || c.Comments != 1 || c.Late || time.Since(c.StageAt) > time.Minute || len(c.Next) == 0 {
		t.Fatalf("card %+v", c)
	}
	// Four days later the item is late; an edit does not start the clock again.
	if _, err := repo.Pool().Exec(ctx, `UPDATE items SET stage_at = now() - interval '4 days' WHERE id = 'b-1'`); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.Pool().Exec(ctx, `UPDATE items SET updated_at = now() WHERE id = 'b-1'`); err != nil {
		t.Fatal(err)
	}
	got = board(p, false, true)
	if c := card(got[domain.WfInReview], "b-1"); c == nil || !c.Late || got[domain.WfDraft].Total != 0 {
		t.Errorf("late: %+v, drafts %d", c, got[domain.WfDraft].Total)
	}
	if c := card(board(p, true, false)[domain.WfInReview], "b-1"); c != nil {
		t.Error("somebody else's item is «mine»")
	}
	// A content editor sees it but cannot approve it.
	editor := cms.Principal{UserID: uid, Email: p.Email, Role: cms.RoleContentEditor}
	if c := card(board(editor, false, false)[domain.WfInReview], "b-1"); c == nil || len(c.Next) != 0 {
		t.Errorf("content editor: %+v", c)
	}
	before, _ := repo.PublishedSince(ctx, time.Now().AddDate(0, 0, -7))
	if err := repo.SetWorkflow(ctx, domain.KindGlossary, "b-2", domain.WfPublished, time.Now()); err != nil {
		t.Fatal(err)
	}
	if after, _ := repo.PublishedSince(ctx, time.Now().AddDate(0, 0, -7)); after != before+1 {
		t.Errorf("published %d, were %d", after, before)
	}
}
