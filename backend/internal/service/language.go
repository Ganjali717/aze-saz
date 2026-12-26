package service

import (
	"context"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// Translation is the ready text of an item in one language.
type Translation struct {
	Fields map[string]string
	Rich   domain.RichDocs
}

// TranslationsFunc returns the ready translations of items by id.
type TranslationsFunc func(ctx context.Context, kind domain.Kind, ids []string, lang string) (map[string]Translation, error)

// WithTranslations makes the catalog answer in the language of the request.
func (c *Catalog) WithTranslations(f TranslationsFunc) *Catalog {
	c.translations = f
	return c
}

type langKey struct{}

// WithLang marks a request as being in English or Russian; any other value
// leaves the texts in Azerbaijani.
func WithLang(ctx context.Context, lang string) context.Context {
	if lang != "en" && lang != "ru" {
		return ctx
	}
	return context.WithValue(ctx, langKey{}, lang)
}

// LangOf is the language of the request: az, en or ru.
func LangOf(ctx context.Context) string {
	if l, ok := ctx.Value(langKey{}).(string); ok {
		return l
	}
	return "az"
}

// localise puts the ready translations over the Azerbaijani texts. A text
// without one stays as it is.
func localise[T any](ctx context.Context, c *Catalog, items []T) error {
	lang, _ := ctx.Value(langKey{}).(string)
	if lang == "" || c.translations == nil || len(items) == 0 {
		return nil
	}
	kind, _, _ := textsOf(&items[0])
	if kind == "" {
		return nil
	}
	ids := make([]string, len(items))
	for i := range items {
		_, ids[i], _ = textsOf(&items[i])
	}
	ready, err := c.translations(ctx, kind, ids, lang)
	if err != nil {
		return err
	}
	for i := range items {
		t, ok := ready[ids[i]]
		if !ok {
			continue
		}
		_, _, texts := textsOf(&items[i])
		e := any(&items[i]).(enveloped).Envelope()
		e.Lang = lang
		rich := domain.RichDocs{}
		for k, d := range e.Rich {
			rich[k] = d
		}
		for name, p := range texts {
			s, ok := t.Fields[name]
			if !ok {
				continue
			}
			switch p := p.(type) {
			case *string:
				*p = s
			case **string:
				*p = &s
			}
			// The formatted version is in the same language as the text.
			delete(rich, name)
			if d, ok := t.Rich[name]; ok {
				rich[name] = d
			}
		}
		e.Rich = rich
	}
	return nil
}

// textsOf names the texts of an item that may be translated
// (cms.TranslatedFields; a test compares the two).
func textsOf(item any) (domain.Kind, string, map[string]any) {
	type m = map[string]any
	switch x := item.(type) {
	case *domain.Ashiq:
		return domain.KindAshiq, x.ID, m{"displayName": &x.DisplayName, "bio": &x.Bio}
	case *domain.Hava:
		return domain.KindHava, x.ID, m{"name": &x.Name, "description": &x.Description, "origin": &x.Origin}
	case *domain.Poem:
		return domain.KindPoem, x.ID, m{"title": &x.Title}
	case *domain.Publication:
		return domain.KindPublication, x.ID, m{"title": &x.Title, "abstract": &x.Abstract}
	case *domain.MediaAsset:
		return domain.KindMedia, x.ID, m{"title": &x.Title}
	case *domain.Notation:
		return domain.KindNotation, x.ID, m{"title": &x.Title, "note": &x.Note}
	case *domain.Place:
		return domain.KindPlace, x.ID, m{"name": &x.Name}
	case *domain.News:
		return domain.KindNews, x.ID, m{"title": &x.Title, "lead": &x.Lead, "body": &x.Body}
	case *domain.Lesson:
		return domain.KindLesson, x.ID, m{"title": &x.Title}
	case *domain.ArchiveItem:
		return domain.KindArchive, x.ID, m{"title": &x.Title, "description": &x.Description}
	case *domain.Page:
		return domain.KindPage, x.ID, m{"title": &x.Title, "lead": &x.Lead, "body": &x.Body}
	case *domain.Instrument:
		return domain.KindInstrument, x.ID, m{"name": &x.Name, "summary": &x.Summary, "description": &x.Description, "history": &x.History}
	case *domain.GlossaryTerm:
		return domain.KindGlossary, x.ID, m{"term": &x.Term, "definition": &x.Definition}
	}
	return "", "", nil
}
