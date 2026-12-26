package seed

import (
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/storetest"
)

func TestEnabledOnlyOutsideProduction(t *testing.T) {
	tests := []struct {
		env  config.Env
		want bool
	}{
		{config.EnvDevelopment, true},
		{config.EnvStaging, true},
		{config.EnvProduction, false},
		{config.EnvTest, false},
	}
	for _, tt := range tests {
		if got := Enabled(tt.env); got != tt.want {
			t.Errorf("Enabled(%s) = %v, want %v", tt.env, got, tt.want)
		}
	}
}

func TestSeedLoadsAndIsValid(t *testing.T) {
	d, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	counts := map[string]int{
		"ashiqs": len(d.Ashiqs), "havas": len(d.Havas), "poems": len(d.Poems), "publications": len(d.Publications),
		"media": len(d.Media), "archive": len(d.Archive), "lessons": len(d.Lessons), "news": len(d.News),
		"places": len(d.Places), "instruments": len(d.Instruments),
	}
	want := map[string]int{
		"ashiqs": 9, "havas": 12, "poems": 16, "publications": 8, "media": 12, "archive": 15,
		"lessons": 6, "news": 5, "places": 7, "instruments": 5,
	}
	for k, n := range want {
		if counts[k] != n {
			t.Errorf("%s: %d items, want %d (prototype v2)", k, counts[k], n)
		}
	}
}

func TestSeedFollowsEditorialRules(t *testing.T) {
	d, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range d.Places {
		if wantSample := p.Slug != "goyce"; p.IsSample != wantSample {
			t.Errorf("place %s: isSample = %v, want %v", p.Slug, p.IsSample, wantSample)
		}
	}
	for _, a := range d.Ashiqs {
		if !a.IsSample || !a.Published() || a.SourceIDs[0] != PlaceholderSourceID {
			t.Errorf("ashiq %s: sample/published/source wrong: %+v", a.ID, a.Editorial)
		}
		// Sample ashiqs are visibly fictional (EM 2026-12-22): no initials
		// that could be read as a real master.
		if !strings.HasPrefix(a.DisplayName, "Nümunə aşıq ") || a.Name != a.DisplayName {
			t.Errorf("ashiq %s: name %q, displayName %q", a.ID, a.Name, a.DisplayName)
		}
	}
	for _, h := range d.Havas {
		if h.DurationSec != nil {
			t.Errorf("hava %s: duration must stay unknown (prototype value is a demo)", h.Slug)
		}
	}
	for _, r := range d.Relations {
		if r.Status != domain.SrcChecking {
			t.Errorf("relation %s: status %s, want checking", r.ID, r.Status)
		}
		if r.From.Kind == domain.KindAshiq && r.To.Kind == domain.KindHava && r.Type != domain.RelAttributed {
			t.Errorf("relation %s: ashiq→hava must be attributed in the seed, got %s", r.ID, r.Type)
		}
	}
	rights := map[string]domain.Rights{}
	for _, p := range d.Publications {
		rights[p.ID] = p.Rights
	}
	if rights["publication-4"] != domain.RightsAbstractOpen {
		t.Errorf(`"Xülasə açıq" must map to abstract_open, got %q`, rights["publication-4"])
	}
}

func TestValidateRejectsBrokenData(t *testing.T) {
	tests := []struct {
		name   string
		mutate func(*storeDataset)
		want   string
	}{
		{"dangling place", func(d *storeDataset) { d.Ashiqs[0].PlaceID = ptr("nowhere") }, "unknown place"},
		{"duplicate slug", func(d *storeDataset) { d.Havas[1].Slug = d.Havas[0].Slug }, "duplicate slug"},
		{"published without source", func(d *storeDataset) { d.Ashiqs[0].SourceIDs = nil }, "published without a source"},
		{"published with pending rights", func(d *storeDataset) { d.Havas[0].Rights = domain.RightsPending }, "rights"},
		{"no Digər", func(d *storeDataset) { d.Taxonomies = d.Taxonomies[1:] }, "Digər"},
		{"relation shape", func(d *storeDataset) { d.Relations[0].Type = domain.RelSungTo }, "cannot link"},
		{"unknown genre", func(d *storeDataset) { d.Ashiqs[0].Genres = []string{"rap"} }, "unknown poem_genre"},
		{"place cycle", func(d *storeDataset) { d.Places[0].ParentID = ptr("pl-a") }, "cycle"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			d := storetest.Fixture()
			if err := Validate(d); err != nil {
				t.Fatalf("fixture must be valid: %v", err)
			}
			tt.mutate(&d)
			err := Validate(d)
			if err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Fatalf("err = %v, want it to mention %q", err, tt.want)
			}
		})
	}
}

type storeDataset = store.Dataset

func ptr[T any](v T) *T { return &v }
