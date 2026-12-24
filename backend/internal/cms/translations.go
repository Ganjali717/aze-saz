package cms

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// TranslatedFields are the texts of a kind the editors translate. Poems and
// epics are translated by nobody but an editor, and only their title: a
// verse in another language is another poem (owner's rule).
var TranslatedFields = map[domain.Kind][]string{
	domain.KindAshiq:       {"displayName", "bio"},
	domain.KindHava:        {"name", "description", "origin"},
	domain.KindPoem:        {"title"},
	domain.KindPublication: {"title", "abstract"},
	domain.KindMedia:       {"title"},
	domain.KindNotation:    {"title", "note"},
	domain.KindPlace:       {"name"},
	domain.KindNews:        {"title", "lead", "body"},
	domain.KindLesson:      {"title"},
	domain.KindArchive:     {"title", "description"},
	domain.KindPage:        {"title", "lead", "body"},
	domain.KindInstrument:  {"name", "summary", "description", "history"},
	domain.KindGlossary:    {"term", "definition"},
}

// Languages the site is translated into.
var Languages = []string{"en", "ru"}

// States of a translation.
const (
	TrChecking = "checking"
	TrReady    = "ready"
)

// Translation is an item in one language.
type Translation struct {
	Lang       string            `json:"lang"`
	Fields     map[string]string `json:"fields"`
	Rich       domain.RichDocs   `json:"rich"`
	Status     string            `json:"status"`
	SourceHash string            `json:"-"`
	// Stale: the Azerbaijani text changed after the translation was saved.
	Stale      bool      `json:"stale"`
	ActorEmail string    `json:"actorEmail"`
	UpdatedAt  time.Time `json:"updatedAt"`
}

// TranslationRow is an item in the list of translations; "" = none yet.
type TranslationRow struct {
	Kind  domain.Kind `json:"kind"`
	ID    string      `json:"id"`
	Title string      `json:"title"`
	EN    string      `json:"en"`
	RU    string      `json:"ru"`
}

// TranslationCounts are the ready ones of all.
type TranslationCounts struct {
	Total int `json:"total"`
	EN    int `json:"en"`
	RU    int `json:"ru"`
}

// TranslationStore keeps translations.
type TranslationStore interface {
	Translations(ctx context.Context, ref domain.Ref) ([]Translation, error)
	// PutTranslation writes over the state of base (nil: none yet); ErrStale
	// when somebody saved meanwhile.
	PutTranslation(ctx context.Context, ref domain.Ref, t Translation, base *time.Time) error
	TranslationList(ctx context.Context, kinds []domain.Kind, state string, limit, offset int) ([]TranslationRow, error)
	CountTranslations(ctx context.Context, kinds []domain.Kind, state string) (int, error)
	TranslationCounts(ctx context.Context, kinds []domain.Kind) (TranslationCounts, error)
}

// SetTranslations turns on translations.
func (s *Service) SetTranslations(t TranslationStore) { s.trans = t }

func translatedKinds() []domain.Kind {
	var out []domain.Kind
	for _, k := range EditableKinds {
		if len(TranslatedFields[k]) > 0 {
			out = append(out, k)
		}
	}
	return out
}

func (s *Service) transOK(p Principal) error {
	if s.trans == nil {
		return ErrUnavailable
	}
	return Require(p, ActRead)
}

func sourceHash(doc ItemDoc) string {
	var f map[string]any
	_ = json.Unmarshal(doc.Fields, &f)
	h := sha256.New()
	for _, k := range TranslatedFields[doc.Kind] {
		v, _ := f[k].(string)
		_, _ = fmt.Fprintf(h, "%s\x00%s\x00", k, v)
	}
	return hex.EncodeToString(h.Sum(nil))[:16]
}

// ItemTranslations returns what is translated of an item.
func (s *Service) ItemTranslations(ctx context.Context, p Principal, ref domain.Ref) ([]Translation, error) {
	if err := s.transOK(p); err != nil {
		return nil, err
	}
	doc, err := s.Get(ctx, p, ref.Kind, ref.ID)
	if err != nil {
		return nil, err
	}
	list, err := s.trans.Translations(ctx, ref)
	if err != nil {
		return nil, err
	}
	hash := sourceHash(doc)
	for i := range list {
		list[i].Stale = list[i].SourceHash != hash
	}
	return list, nil
}

// SaveTranslation writes the texts of an item in one language. Marking it
// ready puts it on the site, so it needs the right to publish; so does a
// change of a ready one that stays ready.
func (s *Service) SaveTranslation(ctx context.Context, p Principal, ref domain.Ref, t Translation, base *time.Time) (Translation, error) {
	if err := s.transOK(p); err != nil {
		return Translation{}, err
	}
	if !CanEditKind(p.Role, ref.Kind) || (t.Status == TrReady && !Can(p.Role, ActPublish)) {
		return Translation{}, ErrForbidden
	}
	allowed := TranslatedFields[ref.Kind]
	if !slices.Contains(Languages, t.Lang) || len(allowed) == 0 {
		return Translation{}, ErrNotFound
	}
	if t.Status != TrChecking && t.Status != TrReady {
		return Translation{}, ValidationError{"unknown status"}
	}
	doc, err := s.Get(ctx, p, ref.Kind, ref.ID)
	if err != nil {
		return Translation{}, err
	}
	fields := map[string]any{}
	for k, v := range t.Fields {
		if !slices.Contains(allowed, k) {
			return Translation{}, ValidationError{"unknown fields: " + k}
		}
		if v = strings.TrimSpace(v); utf8.RuneCountInString(v) > 100_000 {
			return Translation{}, ValidationError{k + " too long"}
		}
		if v != "" {
			fields[k] = v
		}
	}
	if len(t.Rich) > 0 {
		var rich map[string]any
		b, err := json.Marshal(t.Rich)
		if err != nil {
			return Translation{}, err
		}
		if err := json.Unmarshal(b, &rich); err != nil {
			return Translation{}, errRich
		}
		fields["rich"] = rich
		if err := s.applyRich(ctx, ref.Kind, fields); err != nil {
			return Translation{}, err
		}
	}
	t.Rich, t.Fields = nil, map[string]string{}
	if docs, ok := fields["rich"].(map[string]any); ok {
		b, err := json.Marshal(docs)
		if err != nil {
			return Translation{}, err
		}
		if err := json.Unmarshal(b, &t.Rich); err != nil {
			return Translation{}, err
		}
	}
	for _, k := range allowed {
		if v, ok := fields[k].(string); ok && v != "" {
			t.Fields[k] = v
		}
	}
	if t.Status == TrReady && t.Fields[titleField(ref.Kind)] == "" {
		return Translation{}, ValidationError{"required before publishing: " + titleField(ref.Kind)}
	}
	t.SourceHash, t.ActorEmail, t.UpdatedAt, t.Stale = sourceHash(doc), p.Email, s.now().UTC().Truncate(time.Microsecond), false
	if err := s.trans.PutTranslation(ctx, ref, t, base); err != nil {
		return Translation{}, err
	}
	return t, s.auditItem(ctx, p, "translated", ref, map[string]any{"lang": t.Lang, "status": t.Status})
}

func titleField(k domain.Kind) string { return TranslatedFields[k][0] }

// TranslationPage is a page of the list with the counts.
type TranslationPage struct {
	PageOf[TranslationRow]
	Counts TranslationCounts `json:"counts"`
}

// ListTranslations lists what is translated and what is not.
func (s *Service) ListTranslations(ctx context.Context, p Principal, kind domain.Kind, state string, pg Paging) (TranslationPage, error) {
	if err := s.transOK(p); err != nil {
		return TranslationPage{}, err
	}
	kinds := translatedKinds()
	if kind != "" {
		if !slices.Contains(kinds, kind) {
			return TranslationPage{}, ValidationError{"unknown kind"}
		}
		kinds = []domain.Kind{kind}
	}
	if !slices.Contains([]string{"", "none", TrChecking, TrReady}, state) {
		return TranslationPage{}, ValidationError{"invalid query"}
	}
	var out TranslationPage
	items, err := s.trans.TranslationList(ctx, kinds, state, pg.Size, pg.Offset())
	if err != nil {
		return TranslationPage{}, err
	}
	total, err := s.trans.CountTranslations(ctx, kinds, state)
	if err != nil {
		return TranslationPage{}, err
	}
	out.PageOf = pageOf(items, total, pg)
	refs := make([]domain.Ref, len(out.Items))
	for i, r := range out.Items {
		refs[i] = domain.Ref{Kind: r.Kind, ID: r.ID}
	}
	titles, err := s.content.Titles(ctx, refs)
	if err != nil {
		return TranslationPage{}, err
	}
	for i := range out.Items {
		out.Items[i].Title = titles[refs[i]]
	}
	out.Counts, err = s.trans.TranslationCounts(ctx, kinds)
	return out, err
}
