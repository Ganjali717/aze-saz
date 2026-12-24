package cms_test

import (
	"slices"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// One row per kind (EM 23.12): the smallest item that may be published and
// what it still lacks. Taking any one required thing away blocks it.
func TestRulesPerKind(t *testing.T) {
	type m = map[string]any
	ok := cms.Facts{Rights: domain.RightsOpen, Sources: 1}
	file, author := ok, ok
	file.HasFile, author.HasAuthor = true, true
	noSource := cms.Facts{Rights: domain.RightsOpen}
	cases := map[domain.Kind]struct {
		fields      m
		facts       cms.Facts
		recommended string
		percent     int
	}{
		domain.KindAshiq:       {m{"displayName": "Aşıq A"}, ok, "role period placeId genres birthYear bio image", 30},
		domain.KindHava:        {m{"name": "A"}, ok, "group mode meter origin description tuning poemForm region", 27},
		domain.KindPoem:        {m{"title": "A", "text": m{"original": "x", "variants": []any{}}}, author, "genre topic", 71},
		domain.KindPublication: {m{"title": "A", "type": "kitab", "authors": []any{"B"}}, ok, "year field abstract", 62},
		domain.KindMedia:       {m{"title": "A"}, file, "type author license recordedAt", 50},
		domain.KindNotation:    {m{"title": "A", "havaId": "hava-a"}, ok, "note", 80},
		domain.KindPlace:       {m{"name": "A", "level": "kend", "lat": 40.1, "lon": 45.2}, ok, "parentId image", 75},
		domain.KindSource:      {m{"title": "A"}, noSource, "type citation", 50},
		domain.KindNews:        {m{"title": "A", "date": "2026-12-23", "body": "B"}, ok, "category lead image", 62},
		domain.KindLesson:      {m{"title": "A", "steps": []any{"1"}}, ok, "category level", 66},
		domain.KindArchive:     {m{"title": "A"}, ok, "type description date", 50},
		domain.KindPage:        {m{"title": "A"}, noSource, "lead body", 50},
		domain.KindInstrument:  {m{"name": "Saz"}, ok, "summary description history tradition strings frets parts image", 27},
		domain.KindGlossary:    {m{"term": "A", "definition": "B"}, ok, "", 100},
	}
	for _, k := range cms.EditableKinds {
		tc, found := cases[k]
		if !found {
			t.Errorf("%s has no case", k)
			continue
		}
		r := cms.Check(k, tc.fields, tc.facts)
		if len(r.MissingRequired) != 0 || strings.Join(r.MissingRecommended, " ") != tc.recommended || r.Filled != tc.percent {
			t.Errorf("%s: %+v, want %d%% and %q", k, r, tc.percent, tc.recommended)
		}
		for f := range tc.fields {
			less := m{}
			for g, v := range tc.fields {
				if g != f {
					less[g] = v
				}
			}
			if r := cms.Check(k, less, tc.facts); !slices.Equal(r.MissingRequired, []string{f}) {
				t.Errorf("%s without %s: %+v", k, f, r)
			}
		}
		x := tc.facts
		x.Rights = domain.RightsPending
		if r := cms.Check(k, tc.fields, x); !slices.Equal(r.MissingRequired, []string{"rights"}) {
			t.Errorf("%s, rights undecided: %+v", k, r)
		}
		x = tc.facts
		x.Sources = 0
		if r := cms.Check(k, tc.fields, x); (len(r.MissingRequired) == 0) != (k == domain.KindPage || k == domain.KindSource) {
			t.Errorf("%s without sources: %+v", k, r)
		}
		if r := cms.Check(k, m{}, cms.Facts{}); r.Filled != 0 {
			t.Errorf("%s without data: %+v", k, r)
		}
	}
}

func TestSpecialRules(t *testing.T) {
	type m = map[string]any
	ok := cms.Facts{Rights: domain.RightsOpen, Sources: 1}
	missing := func(k domain.Kind, f m, x cms.Facts, name string) bool {
		r := cms.Check(k, f, x)
		return slices.Contains(r.MissingRequired, name) || slices.Contains(r.MissingRecommended, name)
	}
	if !missing(domain.KindPoem, m{"title": "A", "text": m{"original": "x"}}, ok, "ashiqId") {
		t.Error("a poem without an author passes")
	}
	if missing(domain.KindMedia, m{"youtube": m{"id": "x"}}, ok, "file") {
		t.Error("YouTube is not taken for a file")
	}
	if missing(domain.KindPlace, m{"level": "mahal"}, ok, "parentId") {
		t.Error("the mahal is asked for a parent")
	}
	if missing(domain.KindPage, m{"facts": []any{m{"text": "x"}}}, ok, "body") {
		t.Error("a page of facts is asked for a text")
	}
	if !missing(domain.KindGlossary, m{"term": "  "}, ok, "term") {
		t.Error("blanks count as a value")
	}
	// «Naməlum» counts as filled, for every date that may have it.
	for k, fields := range cms.UnknownFields {
		for _, f := range fields {
			x := ok
			x.Unknown = []string{f}
			if missing(k, m{}, x, f) {
				t.Errorf("%s.%s: marked unknown and still missing", k, f)
			}
		}
	}
}
