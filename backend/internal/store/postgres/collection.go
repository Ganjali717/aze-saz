package postgres

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"sort"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres/db"
)

// collection implements store.Collection for one kind: ids, order, filters
// and facets come from the generic items/item_fields index; typed rows are
// fetched by id afterwards.
type collection[T any] struct {
	q      *db.Queries
	kind   domain.Kind
	fields []string
	fetch  func(ctx context.Context, q *db.Queries, ids []string) (map[string]T, error)
}

func (c *collection[T]) Fields() []string { return slices.Clone(c.fields) }

// likePatterns turns folded query words into LIKE patterns; every word must
// occur, like strings.Contains in the memory adapter.
func likePatterns(text string) []string {
	esc := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	words := strings.Fields(text)
	out := make([]string, len(words))
	for i, w := range words {
		out[i] = "%" + esc.Replace(w) + "%"
	}
	return out
}

// filterKeys encodes filters as "field=value"; field names never contain "=".
func filterKeys(filters map[string]string, except string) []string {
	keys := make([]string, 0, len(filters))
	for f, v := range filters {
		if f != except {
			keys = append(keys, f+"="+v)
		}
	}
	sort.Strings(keys)
	return keys
}

func (c *collection[T]) validate(q store.Query) error {
	for f := range q.Filters {
		if !slices.Contains(c.fields, f) {
			return fmt.Errorf("%w: unknown filter %q", store.ErrBadQuery, f)
		}
	}
	for _, f := range q.Facets {
		if !slices.Contains(c.fields, f) {
			return fmt.Errorf("%w: unknown facet %q", store.ErrBadQuery, f)
		}
	}
	return nil
}

func (c *collection[T]) List(ctx context.Context, q store.Query) (store.Page[T], error) {
	if err := c.validate(q); err != nil {
		return store.Page[T]{}, err
	}
	wf := workflows(q.Visibility)
	patterns := likePatterns(q.Text)
	keys := filterKeys(q.Filters, "")

	params := db.ListItemIDsParams{
		Kind: string(c.kind), Workflows: wf, Bare: q.Visibility.Bare(), Patterns: patterns, FilterKeys: keys,
	}
	if q.After != nil {
		params.HasAfter, params.AfterKey, params.AfterID = true, q.After.Key, q.After.ID
	}
	if q.Limit > 0 {
		n := int32(min(q.Limit, 1<<20) + 1) // one extra row tells whether a next page exists
		params.MaxRows = &n
	}
	rows, err := c.q.ListItemIDs(ctx, params)
	if err != nil {
		return store.Page[T]{}, err
	}
	total := int32(len(rows)) // #nosec G115 -- a list of the portal
	if q.Limit > 0 || q.After != nil {
		if total, err = c.q.CountItems(ctx, db.CountItemsParams{
			Kind: string(c.kind), Workflows: wf, Bare: q.Visibility.Bare(), Patterns: patterns, FilterKeys: keys,
		}); err != nil {
			return store.Page[T]{}, err
		}
	}
	page := store.Page[T]{Items: []T{}, Total: int(total), Facets: map[string][]store.FacetValue{}}
	if q.Limit > 0 && len(rows) > q.Limit {
		rows = rows[:q.Limit]
		last := rows[len(rows)-1]
		page.Next = &store.Cursor{Key: last.SortKey, ID: last.ID}
	}
	ids := make([]string, len(rows))
	for i, r := range rows {
		ids[i] = r.ID
	}
	if page.Items, err = c.ordered(ctx, ids); err != nil {
		return store.Page[T]{}, err
	}

	for _, f := range q.Facets {
		counts, err := c.q.FacetCounts(ctx, db.FacetCountsParams{
			Facet: f, Kind: string(c.kind), Workflows: wf, Bare: q.Visibility.Bare(), Patterns: patterns, FilterKeys: filterKeys(q.Filters, f),
		})
		if err != nil {
			return store.Page[T]{}, err
		}
		values := make([]store.FacetValue, len(counts))
		for i, x := range counts {
			values[i] = store.FacetValue{Value: x.Value, Count: int(x.N)}
		}
		page.Facets[f] = values
	}
	return page, nil
}

// ordered fetches the typed rows of ids and returns them in the order of ids.
func (c *collection[T]) ordered(ctx context.Context, ids []string) ([]T, error) {
	out := make([]T, 0, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	byID, err := c.fetch(ctx, c.q, ids)
	if err != nil {
		return nil, err
	}
	for _, id := range ids {
		if it, ok := byID[id]; ok {
			out = append(out, it)
		}
	}
	return out, nil
}

func (c *collection[T]) BySlug(ctx context.Context, slug string, v store.Visibility) (T, error) {
	var zero T
	id, err := c.q.ItemIDBySlug(ctx, db.ItemIDBySlugParams{Kind: string(c.kind), Slug: slug, Workflows: workflows(v), Bare: v.Bare()})
	if errors.Is(err, pgx.ErrNoRows) {
		return zero, store.ErrNotFound
	}
	if err != nil {
		return zero, err
	}
	items, err := c.ordered(ctx, []string{id})
	if err != nil {
		return zero, err
	}
	if len(items) == 0 {
		return zero, store.ErrNotFound
	}
	return items[0], nil
}

func (c *collection[T]) ByIDs(ctx context.Context, ids []string, v store.Visibility) ([]T, error) {
	if len(ids) == 0 {
		return []T{}, nil
	}
	visible, err := c.q.VisibleItemIDs(ctx, db.VisibleItemIDsParams{Ids: ids, Kind: string(c.kind), Workflows: workflows(v), Bare: v.Bare()})
	if err != nil {
		return nil, err
	}
	return c.ordered(ctx, visible)
}

func (c *collection[T]) Neighbours(ctx context.Context, slug string, v store.Visibility) (T, T, error) {
	var zero T
	n, err := c.q.Neighbours(ctx, db.NeighboursParams{Kind: string(c.kind), Slug: slug, Workflows: workflows(v), Bare: v.Bare()})
	if errors.Is(err, pgx.ErrNoRows) {
		return zero, zero, store.ErrNotFound
	}
	if err != nil {
		return zero, zero, err
	}
	if n.Total < 2 {
		return zero, zero, nil
	}
	items, err := c.ordered(ctx, []string{n.PrevID, n.NextID})
	if err != nil || len(items) != 2 {
		return zero, zero, errors.Join(err, errors.New("postgres: neighbours vanished"))
	}
	return items[0], items[1], nil
}

// workflows lists the workflow states v admits, as the queries take them.
func workflows(v store.Visibility) []string {
	ws := v.Workflows()
	out := make([]string, len(ws))
	for i, w := range ws {
		out[i] = string(w)
	}
	return out
}
