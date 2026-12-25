package service

import (
	"context"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/seed"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/memory"
)

// countingStore counts the questions asked about relations.
type countingStore struct {
	store.Store
	relations int
}

func (s *countingStore) Relations(ctx context.Context, q store.RelationQuery) ([]domain.Relation, error) {
	s.relations++
	return s.Store.Relations(ctx, q)
}

// A list asks as often for many cards as for one: no query per card.
func TestCardsAreBatched(t *testing.T) {
	d, err := seed.Load()
	if err != nil {
		t.Fatal(err)
	}
	s := &countingStore{Store: memory.New(d)}
	c := NewCatalog(s)
	asked := func(run func(limit int) (int, error), limit int) (questions, items int) {
		t.Helper()
		s.relations = 0
		items, err := run(limit)
		if err != nil {
			t.Fatal(err)
		}
		return s.relations, items
	}
	for name, run := range map[string]func(int) (int, error){
		"havas": func(n int) (int, error) { l, err := c.Havas(ctx, ListParams{Limit: n}); return len(l.Items), err },
		"poems": func(n int) (int, error) { l, err := c.Poems(ctx, ListParams{Limit: n}); return len(l.Items), err },
		"media": func(n int) (int, error) { l, err := c.Media(ctx, ListParams{Limit: n}); return len(l.Items), err },
	} {
		one, _ := asked(run, 1)
		many, items := asked(run, 48)
		if items < 3 || many != one {
			t.Errorf("%s: %d questions for one card, %d for %d", name, one, many, items)
		}
	}
}
