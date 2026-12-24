package postgres

import (
	"context"
	"encoding/json"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres/db"
)

var _ cms.TranslationStore = (*CMS)(nil)

func textMap(raw []byte) map[string]string {
	m := map[string]string{}
	_ = json.Unmarshal(raw, &m) // written by PutTranslation
	return m
}

// Translations implements cms.TranslationStore.
func (c *CMS) Translations(ctx context.Context, ref domain.Ref) ([]cms.Translation, error) {
	rows, err := c.q.Translations(ctx, db.TranslationsParams{Kind: string(ref.Kind), ID: ref.ID})
	if err != nil {
		return nil, err
	}
	out := make([]cms.Translation, len(rows))
	for i, r := range rows {
		out[i] = cms.Translation{Lang: r.Lang, Fields: textMap(r.Fields), Rich: richDocs(r.Rich), Status: r.Status, SourceHash: r.SourceHash,
			ActorEmail: r.ActorEmail, UpdatedAt: r.UpdatedAt.UTC()}
	}
	return out, nil
}

// PutTranslation implements cms.TranslationStore.
func (c *CMS) PutTranslation(ctx context.Context, ref domain.Ref, t cms.Translation, base *time.Time) error {
	fields, err := json.Marshal(t.Fields)
	if err != nil {
		return err
	}
	n, err := c.q.PutTranslation(ctx, db.PutTranslationParams{Kind: string(ref.Kind), ID: ref.ID, Lang: t.Lang, Fields: fields, Rich: richJSON(t.Rich),
		Status: t.Status, SourceHash: t.SourceHash, ActorEmail: t.ActorEmail, UpdatedAt: t.UpdatedAt, Base: base})
	if err == nil && n == 0 {
		return cms.ErrStale
	}
	return err
}

// TranslationList implements cms.TranslationStore.
func (c *CMS) TranslationList(ctx context.Context, ks []domain.Kind, state string, limit, offset int) ([]cms.TranslationRow, error) {
	rows, err := c.q.TranslationList(ctx, db.TranslationListParams{Kinds: kindStrings(ks), State: state, Lim: int32(limit), Off: int32(offset)}) // #nosec G115 -- bounded by the service
	if err != nil {
		return nil, err
	}
	out := make([]cms.TranslationRow, len(rows))
	for i, r := range rows {
		out[i] = cms.TranslationRow{Kind: domain.Kind(r.Kind), ID: r.ID, EN: str(r.En), RU: str(r.Ru)}
	}
	return out, nil
}

// CountTranslations implements cms.TranslationStore.
func (c *CMS) CountTranslations(ctx context.Context, ks []domain.Kind, state string) (int, error) {
	n, err := c.q.CountTranslations(ctx, db.CountTranslationsParams{Kinds: kindStrings(ks), State: state})
	return int(n), err
}

// TranslationCounts implements cms.TranslationStore.
func (c *CMS) TranslationCounts(ctx context.Context, ks []domain.Kind) (cms.TranslationCounts, error) {
	r, err := c.q.TranslationCounts(ctx, kindStrings(ks))
	return cms.TranslationCounts{Total: int(r.Total), EN: int(r.En), RU: int(r.Ru)}, err
}

// Ready returns the translations the site shows (service.TranslationsFunc).
func (c *CMS) Ready(ctx context.Context, kind domain.Kind, ids []string, lang string) (map[string]service.Translation, error) {
	rows, err := c.q.ReadyTranslations(ctx, db.ReadyTranslationsParams{Kind: string(kind), Lang: lang, Ids: ids})
	if err != nil {
		return nil, err
	}
	out := make(map[string]service.Translation, len(rows))
	for _, r := range rows {
		out[r.ID] = service.Translation{Fields: textMap(r.Fields), Rich: richDocs(r.Rich)}
	}
	return out, nil
}
