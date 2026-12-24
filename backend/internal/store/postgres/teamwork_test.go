package postgres_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
)

func teamEnv(t *testing.T) (*cms.Service, *postgres.CMS, func(string, cms.Role) cms.Principal, domain.Ref) {
	t.Helper()
	svc, repo := cmsService(t)
	svc.SetHistory(repo)
	svc.SetTeamwork(repo)
	ctx := context.Background()
	user := func(email string, role cms.Role) cms.Principal {
		id, err := repo.CreateUser(ctx, email, "$argon2id$x", []byte("x"), role)
		if err != nil {
			t.Fatal(err)
		}
		return cms.Principal{UserID: id, Email: email, Role: role}
	}
	boss := user("boss@test.az", cms.RoleSuperAdmin)
	doc, err := svc.Save(ctx, boss, cms.ItemDoc{Kind: domain.KindNews, Editorial: cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, SourceIDs: []string{"src-1"}, Unknown: []string{"date"}},
		Fields: []byte(`{"slug":"plan","title":"Plan","body":"Mətn","lead":"Qısa","category":"Tədbir","date":null}`)}, true)
	if err != nil {
		t.Fatal(err)
	}
	return svc, repo, user, domain.Ref{Kind: doc.Kind, ID: doc.ID}
}

// Comments: a reply stays with its comment, «@name» reaches the colleague
// until it is closed, only the author or a super admin deletes.
func TestComments(t *testing.T) {
	svc, _, user, ref := teamEnv(t)
	ctx := context.Background()
	nigar, ramil := user("nigar.m@test.az", cms.RoleContentEditor), user("ramil@test.az", cms.RoleMediaArchivist)
	boss := cms.Principal{UserID: "00000000-0000-4000-8000-000000000001", Email: "x@test.az", Role: cms.RoleSuperAdmin}

	c, err := svc.AddComment(ctx, ramil, ref, cms.Comment{Field: "body", Quote: "Mətn", Body: " Mənbə hanı, @Nigar.M? "})
	if err != nil || c.ID == "" {
		t.Fatal(err)
	}
	if _, err := svc.AddComment(ctx, nigar, ref, cms.Comment{ParentID: &c.ID, Body: "Əlavə edirəm"}); err != nil {
		t.Fatal(err)
	}
	team, err := svc.Team(ctx, nigar, ref)
	if err != nil || len(team.Comments) != 2 || team.Comments[0].Body != "Mənbə hanı, @Nigar.M?" || *team.Comments[1].ParentID != c.ID {
		t.Fatalf("%v %+v", err, team)
	}
	reply := team.Comments[1].ID
	if _, err := svc.AddComment(ctx, nigar, ref, cms.Comment{ParentID: &reply, Body: "x"}); !errors.Is(err, cms.ErrNotFound) {
		t.Errorf("a reply to a reply: %v", err)
	}
	for _, bad := range []cms.Comment{{Body: "  "}, {Body: strings.Repeat("ə", 2001)}, {Body: "x", Field: "<b>"}, {Body: "x", Quote: strings.Repeat("ə", 301)}} {
		if _, err := svc.AddComment(ctx, nigar, ref, bad); !errors.As(err, new(cms.ValidationError)) {
			t.Errorf("%.20q: %v", bad.Body, err)
		}
	}
	if _, err := svc.AddComment(ctx, nigar, domain.Ref{Kind: domain.KindNews, ID: "none"}, cms.Comment{Body: "x"}); !errors.Is(err, cms.ErrNotFound) {
		t.Errorf("no such item: %v", err)
	}

	if m, err := svc.Mentions(ctx, nigar); err != nil || len(m) != 1 || m[0].ItemID != ref.ID {
		t.Fatalf("mentions %v %+v", err, m)
	}
	if err := svc.ResolveComment(ctx, nigar, c.ID, true); err != nil {
		t.Fatal(err)
	}
	if m, _ := svc.Mentions(ctx, nigar); len(m) != 0 {
		t.Errorf("closed, still there: %+v", m)
	}
	if err := svc.DeleteComment(ctx, nigar, c.ID); !errors.Is(err, cms.ErrForbidden) {
		t.Errorf("another's comment: %v", err)
	}
	if err := svc.DeleteComment(ctx, boss, c.ID); err == nil {
		team, _ = svc.Team(ctx, nigar, ref)
	}
	if len(team.Comments) != 0 {
		t.Errorf("left: %+v", team.Comments)
	}
	// Presence: the others, not oneself.
	if team, _ := svc.Team(ctx, ramil, ref); len(team.Here) != 1 || team.Here[0] != nigar.Email {
		t.Errorf("here %v", team.Here)
	}
}

// Planned publishing: an approved, complete item only; it goes out in the
// name of the editor who planned it and only while they may publish.
func TestPlannedPublishing(t *testing.T) {
	svc, repo, user, ref := teamEnv(t)
	ctx := context.Background()
	now := time.Now().UTC().Truncate(time.Second)
	svc.SetClock(func() time.Time { return now })
	sci, ed := user("sci@test.az", cms.RoleScienceEditor), user("ed@test.az", cms.RoleContentEditor)
	at := now.Add(time.Hour)
	plan := func(p cms.Principal, at *time.Time) error { return svc.SetPlan(ctx, p, ref, at) }
	move := func(states ...domain.Workflow) {
		t.Helper()
		for _, s := range states {
			if _, err := svc.Transition(ctx, sci, ref.Kind, ref.ID, s); err != nil {
				t.Fatal(err)
			}
		}
	}
	state := func() domain.Workflow { d, _ := svc.Get(ctx, sci, ref.Kind, ref.ID); return d.Workflow }
	planned := func() *cms.Plan { x, _ := svc.Team(ctx, sci, ref); return x.Plan }

	if err := plan(sci, &at); !errors.As(err, new(cms.ValidationError)) {
		t.Errorf("a draft: %v", err)
	}
	move(domain.WfInEdit, domain.WfInReview, domain.WfApproved)
	if err := plan(ed, &at); !errors.Is(err, cms.ErrForbidden) {
		t.Errorf("a content editor: %v", err)
	}
	past := now.Add(-time.Minute)
	if err := plan(sci, &past); !errors.As(err, new(cms.ValidationError)) {
		t.Errorf("the past: %v", err)
	}
	if err := plan(sci, &at); err != nil || planned() == nil || planned().Email != sci.Email {
		t.Fatalf("%v %+v", err, planned())
	}
	if n, err := svc.PublishDue(ctx); n != 0 || err != nil || state() != domain.WfApproved {
		t.Fatalf("too early: %d %v", n, err)
	}
	// Sent back: the plan ends.
	move(domain.WfDraft)
	if planned() != nil {
		t.Error("the plan outlived the stage")
	}
	move(domain.WfInEdit, domain.WfInReview, domain.WfApproved)
	if err := plan(sci, &at); err != nil {
		t.Fatal(err)
	}
	now = at
	if n, err := svc.PublishDue(ctx); n != 1 || err != nil || state() != domain.WfPublished || planned() != nil {
		t.Fatalf("%d %v %s", n, err, state())
	}
	// The planner loses the right meanwhile: nothing goes out, the journal says so.
	move(domain.WfArchived, domain.WfDraft, domain.WfInEdit, domain.WfInReview, domain.WfApproved)
	at = now.Add(time.Hour)
	if err := plan(sci, &at); err != nil {
		t.Fatal(err)
	}
	if err := repo.UpdateUser(ctx, sci.UserID, cms.RoleContentEditor, true); err != nil {
		t.Fatal(err)
	}
	now = at
	if n, err := svc.PublishDue(ctx); n != 0 || err != nil || state() != domain.WfApproved || planned() != nil {
		t.Fatalf("%d %v %s", n, err, state())
	}
	log, err := repo.ListAudit(ctx, cms.AuditFilter{Kind: string(ref.Kind), ID: ref.ID}, cms.Paging{Page: 1, Size: 1})
	if err != nil || log[0].Action != "plan_failed" {
		t.Errorf("%v %+v", err, log)
	}
}
