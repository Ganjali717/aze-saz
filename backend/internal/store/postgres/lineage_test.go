package postgres_test

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// The builder on PostgreSQL: an editor proposes, a publisher confirms, only
// then the site has the link; a version comes back.
func TestLineageBuilder(t *testing.T) {
	svc, repo := cmsService(t)
	svc.SetLineage(repo)
	ctx := context.Background()
	who := func(role cms.Role) cms.Principal {
		id, err := repo.CreateUser(ctx, string(role)+"@test.az", "$argon2id$x", []byte("x"), role)
		if err != nil {
			t.Fatal(err)
		}
		return cms.Principal{UserID: id, Email: string(role) + "@test.az", Role: role}
	}
	boss, editor, archivist := who(cms.RoleSuperAdmin), who(cms.RoleContentEditor), who(cms.RoleMediaArchivist)
	save := func(kind domain.Kind, fields map[string]any) string {
		raw, _ := json.Marshal(fields)
		d, err := svc.Save(ctx, boss, cms.ItemDoc{Kind: kind, Editorial: cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, SourceIDs: []string{}}, Fields: raw}, true)
		if err != nil {
			t.Fatal(err)
		}
		return d.ID
	}
	src := save(domain.KindSource, map[string]any{"slug": "lb-kitab", "title": "Kitab"})
	ashiq := func(slug, name, bio string) string {
		return save(domain.KindAshiq, map[string]any{"slug": slug, "displayName": name, "role": "ustad", "bio": bio})
	}
	a, b, c := ashiq("lb-a", "Aşıq Birinci", ""), ashiq("lb-b", "Aşıq İkinci", "Aşıq Birincinin şəyirdi olub."), ashiq("lb-c", "Aşıq Üçüncü", "")
	link := func(from, to string) cms.LineageLink {
		return cms.LineageLink{Type: domain.RelTeacherOf, From: from, To: to, SourceID: &src, Status: domain.SrcConfirmed}
	}
	doc := func() cms.LineageDoc {
		t.Helper()
		d, err := svc.Lineage(ctx, boss)
		if err != nil {
			t.Fatal(err)
		}
		return d
	}
	live := func() int {
		t.Helper()
		r, err := repo.LineageRelations(ctx)
		if err != nil {
			t.Fatal(err)
		}
		return len(r)
	}
	invalid := func(what string, err error) {
		t.Helper()
		if !errors.As(err, new(cms.ValidationError)) {
			t.Errorf("%s: %v", what, err)
		}
	}
	start := live()

	// The text of the second one names the first: a suggestion, once.
	if n, err := svc.ScanLineage(ctx, editor); err != nil || n != 1 {
		t.Fatalf("scan: %d %v", n, err)
	}
	if n, err := svc.ScanLineage(ctx, editor); err != nil || n != 0 {
		t.Fatalf("scan again: %d %v", n, err)
	}
	sug := doc().Suggestions
	if len(sug) != 1 || sug[0].From != a || sug[0].To != b || sug[0].Snippet != "Aşıq Birincinin şəyirdi olub." || live() != start {
		t.Fatalf("suggestion: %+v", sug)
	}

	// Who may what, and what a link needs.
	if _, err := svc.SaveLink(ctx, archivist, link(a, b)); !errors.Is(err, cms.ErrForbidden) {
		t.Errorf("an archivist saves: %v", err)
	}
	bare := link(a, b)
	bare.SourceID = nil
	_, err := svc.SaveLink(ctx, editor, bare)
	invalid("without a source", err)
	_, err = svc.SaveLink(ctx, editor, link(a, a))
	invalid("to oneself", err)
	_, err = svc.SaveLink(ctx, editor, link(a, "nobody"))
	invalid("to nobody", err)

	// Accepting the suggestion makes a draft; the site has nothing yet.
	accepted := link(a, b)
	accepted.ID = sug[0].ID
	if _, err := svc.SaveLink(ctx, editor, accepted); err != nil {
		t.Fatal(err)
	}
	_, err = svc.SaveLink(ctx, editor, link(a, b))
	invalid("the same link again", err)
	if d := doc(); len(d.Suggestions) != 0 || live() != start || d.Sources[src] != "Kitab" {
		t.Fatalf("after accepting: %+v", d)
	}
	if _, err := svc.PublishLineage(ctx, editor); !errors.Is(err, cms.ErrForbidden) {
		t.Errorf("an editor publishes: %v", err)
	}
	if err := svc.SetPins(ctx, editor, map[string]float64{c: 2.5}); err != nil {
		t.Fatal(err)
	}
	invalid("a pin of nobody", svc.SetPins(ctx, editor, map[string]float64{"nobody": 1}))
	if p, _ := svc.LivePins(ctx); len(p) != 0 {
		t.Errorf("a pin is live before publishing: %v", p)
	}
	if n, err := svc.PublishLineage(ctx, boss); err != nil || n != 1 {
		t.Fatalf("publish: %d %v", n, err)
	}
	if p, _ := svc.LivePins(ctx); p[c] != 2.5 || live() != start+1 {
		t.Errorf("published: %v, %d links", p, live())
	}
	_, err = svc.PublishLineage(ctx, boss)
	invalid("nothing to publish", err)
	// The editor of the ashiq shows the same link, and its history has it.
	item, err := svc.Get(ctx, boss, domain.KindAshiq, b)
	if err != nil || len(item.Relations) != 1 || *item.Relations[0].SourceID != src {
		t.Fatalf("the ashiq: %+v %v", item.Relations, err)
	}

	// A ring does not get out.
	if _, err := svc.SaveLink(ctx, editor, link(b, c)); err != nil {
		t.Fatal(err)
	}
	ring, err := svc.SaveLink(ctx, editor, link(c, a))
	if err != nil {
		t.Fatal(err)
	}
	_, err = svc.PublishLineage(ctx, boss)
	invalid("a ring", err)
	if live() != start+1 {
		t.Fatal("a refused publishing left something behind")
	}
	if err := svc.DropLink(ctx, editor, ring); err != nil {
		t.Fatal(err)
	}

	// The live link turned round and another in its place: both get out.
	at := item.Relations[0].ID
	turned := link(a, c)
	turned.ID = at
	if _, err := svc.SaveLink(ctx, editor, turned); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.SaveLink(ctx, editor, link(a, b)); err != nil {
		t.Fatal(err)
	}
	if n, err := svc.PublishLineage(ctx, boss); err != nil || n != 2 || live() != start+3 {
		t.Fatalf("second: %d %v, %d links", n, err, live())
	}
	// Removing waits for publishing as well.
	if err := svc.DropLink(ctx, editor, at); err != nil {
		t.Fatal(err)
	}
	if live() != start+3 {
		t.Error("removed before publishing")
	}
	if _, err := svc.PublishLineage(ctx, boss); err != nil || live() != start+2 {
		t.Fatalf("removed: %v, %d links", err, live())
	}

	// Back to the first version: drafts, then published.
	if err := svc.RestoreLineage(ctx, editor, 1); !errors.Is(err, cms.ErrForbidden) {
		t.Errorf("an editor restores: %v", err)
	}
	if err := svc.RestoreLineage(ctx, boss, 1); err != nil {
		t.Fatal(err)
	}
	if live() != start+2 {
		t.Error("restored without publishing")
	}
	if _, err := svc.PublishLineage(ctx, boss); err != nil || live() != start+1 {
		t.Fatalf("restored: %v, %d links", err, live())
	}
	if err := svc.RestoreLineage(ctx, boss, 99); !errors.Is(err, cms.ErrNotFound) {
		t.Errorf("no such version: %v", err)
	}

	// A rejected suggestion does not come back.
	links := doc().Links
	if err := svc.DropLink(ctx, editor, links[slices.IndexFunc(links, func(l cms.LineageLink) bool { return l.From == a })].ID); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.PublishLineage(ctx, boss); err != nil {
		t.Fatal(err)
	}
	if n, _ := svc.ScanLineage(ctx, editor); n != 1 {
		t.Fatalf("%d suggestions", n)
	}
	if err := svc.DropLink(ctx, editor, doc().Suggestions[0].ID); err != nil {
		t.Fatal(err)
	}
	if n, _ := svc.ScanLineage(ctx, editor); n != 0 || len(doc().Suggestions) != 0 {
		t.Errorf("a rejected one is back: %d", n)
	}
}
