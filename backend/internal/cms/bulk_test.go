package cms_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

func putItem(repo interface{ PutItem(cms.ItemDoc) }, kind domain.Kind, id string, wf domain.Workflow, rights domain.Rights) domain.Ref {
	repo.PutItem(cms.ItemDoc{Kind: kind, ID: id, Workflow: wf, Editorial: cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: rights},
		Fields: json.RawMessage(fmt.Sprintf(`{"id":%q,"slug":%q,"title":%q}`, id, id, "Ad "+id))})
	return domain.Ref{Kind: kind, ID: id}
}

// Every role × action: what is forbidden stays forbidden in bulk.
func TestBulkRights(t *testing.T) {
	ctx := context.Background()
	trash := cms.BulkRequest{Action: cms.BulkTrash}
	tag := cms.BulkRequest{Action: cms.BulkTags, Add: []string{"a"}}
	assign := cms.BulkRequest{Action: cms.BulkAssign}
	publish := cms.BulkRequest{Action: cms.BulkWorkflow, To: domain.WfApproved}
	edit := cms.BulkRequest{Action: cms.BulkWorkflow, To: domain.WfInEdit}
	for _, tc := range []struct {
		role cms.Role
		kind domain.Kind
		from domain.Workflow
		req  cms.BulkRequest
		want string // "ok", "403" (whole request) or the code of the item
	}{
		{cms.RoleSuperAdmin, domain.KindPoem, domain.WfDraft, trash, "ok"},
		{cms.RoleScienceEditor, domain.KindPoem, domain.WfDraft, trash, "ok"},
		{cms.RoleContentEditor, domain.KindPoem, domain.WfDraft, trash, "403"},
		{cms.RoleMediaArchivist, domain.KindMedia, domain.WfDraft, trash, "403"},
		{cms.RoleContentEditor, domain.KindPoem, domain.WfDraft, cms.BulkRequest{Action: cms.BulkRestore}, "403"},
		{cms.RoleContentEditor, domain.KindPoem, domain.WfDraft, tag, "ok"},
		{cms.RoleMediaArchivist, domain.KindMedia, domain.WfDraft, tag, "ok"},
		{cms.RoleMediaArchivist, domain.KindPoem, domain.WfDraft, tag, "forbidden"},
		{cms.RoleMediaArchivist, domain.KindPoem, domain.WfDraft, assign, "forbidden"},
		{cms.RoleScienceEditor, domain.KindPoem, domain.WfInReview, publish, "ok"},
		{cms.RoleContentEditor, domain.KindPoem, domain.WfInReview, publish, "forbidden"},
		{cms.RoleMediaArchivist, domain.KindMedia, domain.WfInReview, publish, "forbidden"},
		{cms.RoleMediaArchivist, domain.KindMedia, domain.WfDraft, edit, "ok"},
		{cms.RoleMediaArchivist, domain.KindPoem, domain.WfDraft, edit, "forbidden"},
		{cms.Role("nobody"), domain.KindPoem, domain.WfDraft, tag, "403"},
	} {
		svc, repo := histEnv(t)
		ref := putItem(repo, tc.kind, "x", tc.from, domain.RightsOpen)
		if tc.req.Action == cms.BulkAssign {
			_ = repo.PutWork(ctx, ref.Kind, ref.ID, cms.Work{Assignee: &cms.Person{ID: "x", Email: "x@test.az"}})
		}
		tc.req.Refs = []domain.Ref{ref}
		res, err := svc.Bulk(ctx, cms.Principal{UserID: "u", Email: "u@test.az", Role: tc.role}, tc.req)
		got := "ok"
		switch {
		case errors.Is(err, cms.ErrForbidden):
			got = "403"
		case err != nil:
			got = err.Error()
		case len(res.Failed) == 1:
			got = res.Failed[0].Code
		case len(res.Done) != 1:
			got = "nothing done"
		}
		if got != tc.want {
			t.Errorf("%s %s %s %s: %s, want %s", tc.role, tc.kind, tc.req.Action, tc.req.To, got, tc.want)
		}
	}
}

// A mixed selection: what can move moves, the rest is reported with its
// reason; everything is audited; the undo is offered only when it works.
func TestBulkReportsEveryItem(t *testing.T) {
	ctx := context.Background()
	svc, repo := histEnv(t)
	p := cms.Principal{UserID: "u", Email: "u@test.az", Role: cms.RoleSuperAdmin}
	ok := putItem(repo, domain.KindPage, "ok", domain.WfApproved, domain.RightsOpen)
	same := putItem(repo, domain.KindPage, "same", domain.WfPublished, domain.RightsOpen)
	noSource := putItem(repo, domain.KindPoem, "no-source", domain.WfApproved, domain.RightsOpen)
	draft := putItem(repo, domain.KindPage, "draft", domain.WfDraft, domain.RightsOpen)
	gone := domain.Ref{Kind: domain.KindPoem, ID: "gone"}
	res, err := svc.Bulk(ctx, p, cms.BulkRequest{Action: cms.BulkWorkflow, To: domain.WfPublished, Refs: []domain.Ref{ok, same, noSource, draft, gone}})
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Done) != 1 || res.Done[0].ID != "ok" || res.Done[0].Workflow != domain.WfApproved {
		t.Errorf("done %+v", res.Done)
	}
	why := map[string]string{}
	for _, f := range res.Failed {
		why[f.Title] = f.Code + " " + f.Message
	}
	if len(why) != 3 || !strings.Contains(why["Ad no-source"], "source") || !strings.Contains(why["Ad draft"], "cannot move") || why["gone"] != "not_found " {
		t.Errorf("failed %v", why)
	}
	if res.Undo {
		t.Error("published → approved is not a move, but the undo is offered")
	}
	if n := strings.Count(strings.Join(repo.Actions(), ","), "workflow"); n != 1 {
		t.Errorf("%d audit entries", n)
	}

	// Tags: add, remove, and back with Set.
	a, b := putItem(repo, domain.KindPoem, "a", domain.WfDraft, domain.RightsOpen), putItem(repo, domain.KindPoem, "b", domain.WfDraft, domain.RightsOpen)
	_ = repo.PutWork(ctx, a.Kind, a.ID, cms.Work{Tags: []string{"köhnə", "bahar"}})
	res, err = svc.Bulk(ctx, p, cms.BulkRequest{Action: cms.BulkTags, Refs: []domain.Ref{a, b}, Add: []string{"  yeni   etiket ", "bahar"}, Remove: []string{"köhnə"}})
	if err != nil || len(res.Done) != 2 || !res.Undo || !slices.Equal(res.Done[0].Tags, []string{"köhnə", "bahar"}) {
		t.Fatalf("tags: %v %+v", err, res)
	}
	if w, _ := repo.Work(ctx, a.Kind, a.ID); !slices.Equal(w.Tags, []string{"bahar", "yeni etiket"}) {
		t.Errorf("tags %v", w.Tags)
	}
	before := res.Done[0].Tags
	if _, err = svc.Bulk(ctx, p, cms.BulkRequest{Action: cms.BulkTags, Refs: []domain.Ref{a}, Set: &before}); err != nil {
		t.Fatal(err)
	}
	if w, _ := repo.Work(ctx, a.Kind, a.ID); !slices.Equal(w.Tags, before) {
		t.Errorf("after the undo %v", w.Tags)
	}

	for name, bad := range map[string]cms.BulkRequest{
		"nothing": {Action: cms.BulkTags}, "unknown action": {Action: "x", Refs: []domain.Ref{a}},
		"tag": {Action: cms.BulkTags, Refs: []domain.Ref{a}, Add: []string{"<b>"}}, "too many": {Action: cms.BulkTags, Refs: make([]domain.Ref, cms.MaxBulk+1)},
		"stage": {Action: cms.BulkWorkflow, To: "x", Refs: []domain.Ref{a}},
	} {
		if _, err := svc.Bulk(ctx, p, bad); !errors.As(err, new(cms.ValidationError)) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

// An item goes to active editors only.
func TestAssign(t *testing.T) {
	ctx := context.Background()
	svc, repo := histEnv(t)
	p := cms.Principal{UserID: "u", Email: "u@test.az", Role: cms.RoleContentEditor}
	active, _ := repo.CreateUser(ctx, "nigar@test.az", "", nil, cms.RoleContentEditor)
	off, _ := repo.CreateUser(ctx, "old@test.az", "", nil, cms.RoleContentEditor)
	_ = repo.UpdateUser(ctx, off, cms.RoleContentEditor, false)
	ref := putItem(repo, domain.KindPoem, "a", domain.WfDraft, domain.RightsOpen)
	give := func(id *string) (cms.BulkResult, error) {
		return svc.Bulk(ctx, p, cms.BulkRequest{Action: cms.BulkAssign, Refs: []domain.Ref{ref}, AssigneeID: id})
	}
	if res, err := give(&active); err != nil || len(res.Done) != 1 || res.Done[0].AssigneeID != nil {
		t.Fatalf("%v %+v", err, res)
	}
	if res, err := give(&active); err != nil || len(res.Done)+len(res.Failed) != 0 {
		t.Errorf("again: %v %+v", err, res)
	}
	bad := "00000000-0000-4000-8000-999999999999"
	for _, id := range []string{off, bad, "x"} {
		if _, err := give(&id); !errors.As(err, new(cms.ValidationError)) {
			t.Errorf("%s: %v", id, err)
		}
	}
	if res, err := give(nil); err != nil || len(res.Done) != 1 || *res.Done[0].AssigneeID != active {
		t.Errorf("clear: %v %+v", err, res)
	}
	if !strings.Contains(strings.Join(repo.Actions(), ","), "assigned") {
		t.Errorf("audit %v", repo.Actions())
	}
	people, err := svc.Editors(ctx, p)
	if err != nil || len(people) != 1 || people[0].ID != active {
		t.Errorf("editors %v %v", err, people)
	}
}

func TestViews(t *testing.T) {
	ctx := context.Background()
	svc, repo := histEnv(t)
	svc.SetViews(repo)
	p := cms.Principal{UserID: "00000000-0000-4000-8000-000000000001", Role: cms.RoleContentEditor}
	v, err := svc.SaveView(ctx, p, cms.View{Name: "  Mənim   şeirlərim ", Query: "kind=poem&assignee=me"})
	if err != nil || v.ID == "" || v.Name != "Mənim şeirlərim" {
		t.Fatalf("%v %+v", err, v)
	}
	if _, err := svc.SaveView(ctx, p, cms.View{Name: "Mənim şeirlərim", Query: ""}); !errors.Is(err, cms.ErrConflict) {
		t.Errorf("same name: %v", err)
	}
	for _, bad := range []cms.View{{Name: ""}, {Name: "<b>"}, {Name: "a", Query: "evil=1"}, {Name: "a", Query: "kind=x"}, {Name: strings.Repeat("ə", 61)}} {
		if _, err := svc.SaveView(ctx, p, bad); !errors.As(err, new(cms.ValidationError)) {
			t.Errorf("%+v: %v", bad, err)
		}
	}
	other := cms.Principal{UserID: "00000000-0000-4000-8000-000000000002", Role: cms.RoleSuperAdmin}
	if vs, _ := svc.ListViews(ctx, other); len(vs) != 0 {
		t.Errorf("another editor sees %v", vs)
	}
	if err := svc.DeleteView(ctx, other, v.ID); !errors.Is(err, cms.ErrNotFound) {
		t.Errorf("another editor deletes: %v", err)
	}
	if err := svc.DeleteView(ctx, p, v.ID); err != nil {
		t.Error(err)
	}
}
