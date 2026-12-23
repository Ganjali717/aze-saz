package service

import (
	"maps"
	"slices"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// The site can show every text the editors can translate.
func TestTextsMatchTheCMS(t *testing.T) {
	seen := 0
	for _, item := range []any{&domain.Ashiq{}, &domain.Hava{}, &domain.Poem{}, &domain.Publication{}, &domain.MediaAsset{}, &domain.Notation{},
		&domain.Place{}, &domain.News{}, &domain.Lesson{}, &domain.ArchiveItem{}, &domain.Page{}, &domain.Instrument{}, &domain.GlossaryTerm{}} {
		kind, _, texts := textsOf(item)
		want := slices.Sorted(slices.Values(cms.TranslatedFields[kind]))
		if got := slices.Sorted(maps.Keys(texts)); !slices.Equal(got, want) {
			t.Errorf("%s: %v, the CMS has %v", kind, got, want)
		}
		seen++
	}
	if seen != len(cms.TranslatedFields) {
		t.Errorf("%d kinds, the CMS has %d", seen, len(cms.TranslatedFields))
	}
}
