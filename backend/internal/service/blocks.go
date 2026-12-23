package service

import (
	"context"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// Cards returns the cards of a kind as the lists of the site have them: the
// chosen ids in their order, or the first limit items (byTitle, else the
// newest). What is not published is left out.
func (c *Catalog) Cards(ctx context.Context, kind domain.Kind, ids []string, limit int, byTitle bool) ([]any, error) {
	switch kind {
	case domain.KindAshiq:
		places, err := c.places(ctx)
		if err != nil {
			return nil, err
		}
		return cardsOf(ctx, c, c.s.Ashiqs(), ids, limit, byTitle, func(xs []domain.Ashiq) ([]AshiqCard, error) { return cards(xs, places), nil })
	case domain.KindHava:
		return cardsOf(ctx, c, c.s.Havas(), ids, limit, byTitle, func(xs []domain.Hava) ([]HavaCard, error) { return c.havaCards(ctx, xs) })
	case domain.KindPoem:
		return cardsOf(ctx, c, c.s.Poems(), ids, limit, byTitle, func(xs []domain.Poem) ([]PoemCard, error) { return c.poemCards(ctx, xs) })
	case domain.KindPublication:
		return cardsOf(ctx, c, c.s.Publications(), ids, limit, byTitle, same[domain.Publication])
	case domain.KindMedia:
		return cardsOf(ctx, c, c.s.Media(), ids, limit, byTitle, func(xs []domain.MediaAsset) ([]MediaCard, error) { return c.mediaCards(ctx, xs) })
	case domain.KindArchive:
		return cardsOf(ctx, c, c.s.Archive(), ids, limit, byTitle, same[domain.ArchiveItem])
	case domain.KindLesson:
		return cardsOf(ctx, c, c.s.Lessons(), ids, limit, byTitle, same[domain.Lesson])
	case domain.KindNews:
		// The list of news is by date already.
		return cardsOf(ctx, c, c.s.News(), ids, limit, true, same[domain.News])
	case domain.KindInstrument:
		return cardsOf(ctx, c, c.s.Instruments(), ids, limit, byTitle, same[domain.Instrument])
	case domain.KindPlace:
		places, err := c.places(ctx)
		if err != nil {
			return nil, err
		}
		return cardsOf(ctx, c, c.s.Places(), ids, limit, byTitle, func(xs []domain.Place) ([]PlaceCard, error) {
			out := make([]PlaceCard, len(xs))
			for i, p := range xs {
				out[i] = PlaceCard{Place: p, Chain: chain(places, p.ParentID)}
			}
			return out, nil
		})
	}
	return []any{}, nil
}

func cardsOf[T, V any](ctx context.Context, c *Catalog, col store.Collection[T], ids []string, limit int, listOrder bool, conv func([]T) ([]V, error)) ([]any, error) {
	var items []T
	var err error
	if len(ids) > 0 {
		items, err = col.ByIDs(ctx, ids, pub)
	} else {
		var p store.Page[T]
		q := store.Query{Visibility: pub, Limit: limit}
		if !listOrder {
			q.Limit = 0 // the newest of all
		}
		p, err = col.List(ctx, q)
		items = p.Items
	}
	if err != nil {
		return nil, mapErr(err)
	}
	if len(ids) == 0 && !listOrder {
		items = newest(items, limit)
	}
	if err := withPictures(ctx, c, items); err != nil {
		return nil, err
	}
	vs, err := conv(items)
	if err != nil {
		return nil, err
	}
	out := make([]any, len(vs))
	for i, v := range vs {
		out[i] = v
	}
	return out, nil
}

// newest keeps the limit items changed last, the latest first.
func newest[T any](items []T, limit int) []T {
	at := func(i int) int64 { return any(&items[i]).(enveloped).Envelope().UpdatedAt.UnixNano() }
	n := min(limit, len(items))
	for i := range n {
		best := i
		for j := i + 1; j < len(items); j++ {
			if at(j) > at(best) {
				best = j
			}
		}
		// Moved, not swapped: items of the same moment keep the list's order.
		x := items[best]
		copy(items[i+1:best+1], items[i:best])
		items[i] = x
	}
	return items[:n]
}
