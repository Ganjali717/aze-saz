package cmstest

import (
	"context"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

var _ cms.TranslationStore = (*Repo)(nil)

// Translations implements cms.TranslationStore: the tests of translations
// run on PostgreSQL, here there are none.
func (r *Repo) Translations(context.Context, domain.Ref) ([]cms.Translation, error) {
	return []cms.Translation{}, nil
}

// PutTranslation implements cms.TranslationStore.
func (r *Repo) PutTranslation(context.Context, domain.Ref, cms.Translation, *time.Time) error {
	return nil
}

// TranslationList implements cms.TranslationStore.
func (r *Repo) TranslationList(context.Context, []domain.Kind, string, int, int) ([]cms.TranslationRow, error) {
	return []cms.TranslationRow{}, nil
}

// CountTranslations implements cms.TranslationStore.
func (r *Repo) CountTranslations(context.Context, []domain.Kind, string) (int, error) { return 0, nil }

// TranslationCounts implements cms.TranslationStore.
func (r *Repo) TranslationCounts(context.Context, []domain.Kind) (cms.TranslationCounts, error) {
	return cms.TranslationCounts{}, nil
}
