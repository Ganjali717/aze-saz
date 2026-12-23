package cms_test

import (
	"slices"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

func TestCompleteness(t *testing.T) {
	for _, tc := range []struct {
		name    string
		kind    domain.Kind
		fields  map[string]any
		rights  domain.Rights
		sources int
		file    bool
		percent int
		missing []string
	}{
		{"empty term", domain.KindGlossary, map[string]any{"term": "", "definition": nil}, domain.RightsUnknown, 0, false, 0, []string{"term", "definition", "sources", "rights"}},
		{"half a term", domain.KindGlossary, map[string]any{"term": "Saz"}, domain.RightsOpen, 0, false, 50, []string{"definition", "sources"}},
		{"poem with one text layer", domain.KindPoem, map[string]any{"title": "A", "genre": "qosma", "topic": "B", "text": map[string]any{"original": "x", "variants": []any{}}}, domain.RightsOpen, 1, false, 100, nil},
		{"poem without text", domain.KindPoem, map[string]any{"title": "A", "genre": "qosma", "topic": "B", "text": map[string]any{"original": nil, "variants": []any{}}}, domain.RightsOpen, 1, false, 83, []string{"text"}},
		{"YouTube instead of a file", domain.KindMedia, map[string]any{"title": "A", "type": "x", "author": "B", "license": "C", "recordedAt": "1990", "youtube": map[string]any{"id": "x"}}, domain.RightsOpen, 1, false, 100, nil},
		{"the mahal has no parent", domain.KindPlace, map[string]any{"name": "A", "level": "mahal", "lat": 40.1}, domain.RightsOpen, 1, false, 100, nil},
		{"a page of facts", domain.KindPage, map[string]any{"title": "A", "lead": "B", "facts": []any{map[string]any{"text": "x"}}}, domain.RightsOpen, 0, false, 100, nil},
	} {
		p, m := cms.Completeness(tc.kind, tc.fields, tc.rights, tc.sources, tc.file)
		if p != tc.percent || !slices.Equal(m, tc.missing) {
			t.Errorf("%s: %d %v, want %d %v", tc.name, p, m, tc.percent, tc.missing)
		}
	}
	for _, k := range cms.EditableKinds {
		if p, m := cms.Completeness(k, map[string]any{}, domain.RightsUnknown, 0, false); p != 0 || len(m) < 3 {
			t.Errorf("%s without data: %d %v", k, p, m)
		}
	}
}
