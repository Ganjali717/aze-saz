package memory

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/derive"
)

// entry is an item with its derived index values (sort key, folded search
// text, filter fields), the same ones the postgres adapter stores.
type entry[T any] struct {
	item      T
	id, slug  string
	key, text string
	ed        domain.Editorial
	fields    map[string][]string
	noText    bool
}

// collection is an immutable, sorted in-memory implementation of
// store.Collection.
type collection[T any] struct {
	entries []entry[T]
	bySlug  map[string]int
	fields  []string
}

func newCollection[T any](fields []string, items []T, describe func(T) derive.Row) *collection[T] {
	c := &collection[T]{fields: fields, bySlug: make(map[string]int, len(items))}
	for _, it := range items {
		if m, ok := any(&it).(interface{ MarkDraft() }); ok {
			m.MarkDraft()
		}
		r := describe(it)
		c.entries = append(c.entries, entry[T]{
			item: it, id: r.ID, slug: r.Slug, key: r.SortKey, text: r.SearchNorm, ed: r.Editorial, fields: r.Fields, noText: r.NoText,
		})
	}
	slices.SortFunc(c.entries, func(a, b entry[T]) int {
		return cmp.Or(strings.Compare(a.key, b.key), strings.Compare(a.id, b.id))
	})
	for i, e := range c.entries {
		c.bySlug[e.slug] = i
	}
	return c
}

func visible[T any](e entry[T], v store.Visibility) bool {
	return v.Admits(e.ed.Workflow) && (!e.noText || v.Bare())
}

func (c *collection[T]) Fields() []string { return slices.Clone(c.fields) }

func (c *collection[T]) List(_ context.Context, q store.Query) (store.Page[T], error) {
	for f := range q.Filters {
		if !slices.Contains(c.fields, f) {
			return store.Page[T]{}, fmt.Errorf("%w: unknown filter %q", store.ErrBadQuery, f)
		}
	}
	for _, f := range q.Facets {
		if !slices.Contains(c.fields, f) {
			return store.Page[T]{}, fmt.Errorf("%w: unknown facet %q", store.ErrBadQuery, f)
		}
	}
	words := strings.Fields(q.Text)

	page := store.Page[T]{Items: []T{}, Facets: map[string][]store.FacetValue{}}
	counts := make(map[string]map[string]int, len(q.Facets))
	for _, f := range q.Facets {
		counts[f] = map[string]int{}
	}
	var matched []entry[T]
	for _, e := range c.entries {
		if !visible(e, q.Visibility) || !containsAll(e.text, words) {
			continue
		}
		failed := failingFilters(e, q.Filters)
		for _, f := range q.Facets {
			// A facet ignores its own filter, so the client can switch values.
			if len(failed) == 0 || (len(failed) == 1 && failed[0] == f) {
				for _, v := range e.fields[f] {
					counts[f][v]++
				}
			}
		}
		if len(failed) == 0 {
			matched = append(matched, e)
		}
	}
	page.Total = len(matched)
	for f, m := range counts {
		values := make([]store.FacetValue, 0, len(m))
		for v, n := range m {
			values = append(values, store.FacetValue{Value: v, Count: n})
		}
		slices.SortFunc(values, func(a, b store.FacetValue) int {
			return cmp.Or(cmp.Compare(b.Count, a.Count), strings.Compare(a.Value, b.Value))
		})
		page.Facets[f] = values
	}

	start := 0
	if q.After != nil {
		start = len(matched)
		for i, e := range matched {
			if cmp.Or(strings.Compare(e.key, q.After.Key), strings.Compare(e.id, q.After.ID)) > 0 {
				start = i
				break
			}
		}
	}
	end := len(matched)
	if q.Limit > 0 && start+q.Limit < end {
		end = start + q.Limit
	}
	for _, e := range matched[start:end] {
		page.Items = append(page.Items, e.item)
	}
	if end < len(matched) && end > start {
		last := matched[end-1]
		page.Next = &store.Cursor{Key: last.key, ID: last.id}
	}
	return page, nil
}

func failingFilters[T any](e entry[T], filters map[string]string) []string {
	var failed []string
	for f, want := range filters {
		if !slices.Contains(e.fields[f], want) {
			failed = append(failed, f)
		}
	}
	return failed
}

func containsAll(text string, words []string) bool {
	for _, w := range words {
		if !strings.Contains(text, w) {
			return false
		}
	}
	return true
}

func (c *collection[T]) BySlug(_ context.Context, slug string, v store.Visibility) (T, error) {
	var zero T
	i, ok := c.bySlug[slug]
	if !ok || !visible(c.entries[i], v) {
		return zero, store.ErrNotFound
	}
	return c.entries[i].item, nil
}

func (c *collection[T]) ByIDs(_ context.Context, ids []string, v store.Visibility) ([]T, error) {
	byID := make(map[string]int, len(c.entries))
	for i, e := range c.entries {
		byID[e.id] = i
	}
	out := make([]T, 0, len(ids))
	for _, id := range ids {
		if i, ok := byID[id]; ok && visible(c.entries[i], v) {
			out = append(out, c.entries[i].item)
		}
	}
	return out, nil
}

func (c *collection[T]) Neighbours(_ context.Context, slug string, v store.Visibility) (T, T, error) {
	var zero T
	var vis []entry[T]
	pos := -1
	for _, e := range c.entries {
		if visible(e, v) {
			if e.slug == slug {
				pos = len(vis)
			}
			vis = append(vis, e)
		}
	}
	if pos < 0 {
		return zero, zero, store.ErrNotFound
	}
	if len(vis) < 2 {
		return zero, zero, nil
	}
	n := len(vis)
	return vis[(pos-1+n)%n].item, vis[(pos+1)%n].item, nil
}

// total counts the visible items.
func (c *collection[T]) total(v store.Visibility) int {
	n := 0
	for _, e := range c.entries {
		if visible(e, v) {
			n++
		}
	}
	return n
}
