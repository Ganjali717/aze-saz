package service

import (
	"context"
	"maps"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// Home block sizes. Ashiqs and havas come only from the editors' manual
// selection (DECISIONS 2026-12-21 §5); the rest are the latest items.
const (
	homePublications = 4
	homeMedia        = 3
	homeNews         = 3
)

// Home assembles the home page. Unpublished featured items are dropped.
func (c *Catalog) Home(ctx context.Context) (Home, error) {
	f, err := c.s.Featured(ctx)
	if err != nil {
		return Home{}, err
	}
	places, err := c.places(ctx)
	if err != nil {
		return Home{}, err
	}
	var h Home
	ashiqs, err := c.s.Ashiqs().ByIDs(ctx, f.AshiqIDs, pub)
	if err != nil {
		return Home{}, err
	}
	if err := withPictures(ctx, c, ashiqs); err != nil {
		return Home{}, err
	}
	h.Ashiqs = cards(ashiqs, places)

	havas, err := c.s.Havas().ByIDs(ctx, f.HavaIDs, pub)
	if err != nil {
		return Home{}, err
	}
	if err := withPictures(ctx, c, havas); err != nil {
		return Home{}, err
	}
	if h.Havas, err = c.havaCards(ctx, havas); err != nil {
		return Home{}, err
	}
	if w := f.HavaOfWeek; w != nil && c.inWindow(w) {
		week, err := c.s.Havas().ByIDs(ctx, []string{w.HavaID}, pub)
		if err != nil {
			return Home{}, err
		}
		if cs, err := c.havaCards(ctx, week); err != nil {
			return Home{}, err
		} else if len(cs) == 1 {
			h.HavaOfWeek = &cs[0]
		}
	}

	if h.AshiqOfWeek, err = c.ashiqOfWeek(ctx, places); err != nil {
		return Home{}, err
	}

	pubs, err := c.s.Publications().List(ctx, store.Query{Limit: homePublications, Visibility: pub})
	if err != nil {
		return Home{}, err
	}
	if err := withPictures(ctx, c, pubs.Items); err != nil {
		return Home{}, err
	}
	h.Publications = pubs.Items
	media, err := c.s.Media().List(ctx, store.Query{Limit: homeMedia, Visibility: pub})
	if err != nil {
		return Home{}, err
	}
	if h.Media, err = c.mediaCards(ctx, media.Items); err != nil {
		return Home{}, err
	}
	news, err := c.s.News().List(ctx, store.Query{Limit: homeNews, Visibility: pub})
	if err != nil {
		return Home{}, err
	}
	h.News = news.Items
	if h.Verses, err = c.verses(ctx); err != nil {
		return Home{}, err
	}
	h.Counts, err = c.Counts(ctx)
	return h, err
}

const (
	homeVerses   = 7
	versePoems   = 100
	verseLineMax = 90 // characters: a longer line is prose
)

// verses takes the first two lines of open poems. Every day it starts at
// another poem; the visitor goes on with «Başqa misra».
func (c *Catalog) verses(ctx context.Context) ([]Verse, error) {
	poems, err := c.s.Poems().List(ctx, store.Query{Limit: versePoems, Visibility: pub})
	if err != nil {
		return nil, err
	}
	var with []domain.Poem
	for _, p := range poems.Items {
		if p.Rights == domain.RightsOpen && len(firstLines(p.Text)) == 2 {
			with = append(with, p)
		}
	}
	out := []Verse{}
	if len(with) == 0 {
		return out, nil
	}
	day := int(c.now().UTC().Unix() / 86400)
	var chosen []domain.Poem
	for i := range min(homeVerses, len(with)) {
		chosen = append(chosen, with[(day+i)%len(with)])
	}
	cs, err := c.poemCards(ctx, chosen)
	if err != nil {
		return nil, err
	}
	for _, p := range cs {
		out = append(out, Verse{Lines: firstLines(p.Text), Slug: p.Slug, Title: p.Title, Author: p.Author})
	}
	return out, nil
}

// firstLines returns the first two lines of the text a poem page shows
// first, or fewer when there are none that look like verse.
func firstLines(t domain.PoemText) []string {
	for _, s := range []*string{t.Published, t.Normalized, t.Original} {
		if s == nil {
			continue
		}
		var out []string
		for line := range strings.Lines(*s) {
			line = strings.TrimSpace(line)
			if line == "" {
				continue
			}
			if utf8.RuneCountInString(line) > verseLineMax {
				break
			}
			if out = append(out, line); len(out) == 2 {
				return out
			}
		}
	}
	return nil
}

// inWindow reports whether today falls in the optional from/to dates
// (YYYY-MM-DD, inclusive).
func (c *Catalog) inWindow(w *domain.HavaOfWeek) bool {
	today := c.now().UTC().Format("2006-01-02")
	return (w.From == nil || *w.From <= today) && (w.To == nil || today <= *w.To)
}

// Counts returns the number of public items per section (quick cards).
func (c *Catalog) Counts(ctx context.Context) (map[string]int, error) {
	sections := map[string]domain.Kind{
		"ashiqs": domain.KindAshiq, "havas": domain.KindHava, "poems": domain.KindPoem,
		"publications": domain.KindPublication, "media": domain.KindMedia, "notations": domain.KindNotation,
		"archive": domain.KindArchive, "lessons": domain.KindLesson, "news": domain.KindNews, "instruments": domain.KindInstrument,
	}
	n, err := c.s.Totals(ctx, slices.Collect(maps.Values(sections)), pub)
	if err != nil {
		return nil, err
	}
	out := make(map[string]int, len(sections))
	for name, kind := range sections {
		out[name] = n[kind]
	}
	return out, nil
}
