// Package store defines the storage ports. Adapters (memory now, postgres in
// M1.5) implement them, and the same contract tests in storetest run against
// every adapter.
package store

import (
	"context"
	"errors"
	"slices"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

var (
	// ErrNotFound means no visible item matches.
	ErrNotFound = errors.New("store: not found")
	// ErrBadQuery means the query uses a filter or facet the collection does not have.
	ErrBadQuery = errors.New("store: bad query")
)

// Visibility selects which workflow states a read may return.
type Visibility int

const (
	// PublicOnly returns only published items. The public API always uses it.
	PublicOnly Visibility = iota
	// AllStates returns items in any workflow state (CMS, M3).
	AllStates
	// Preview returns everything except archived items: the public API of
	// development and staging shows drafts (marked IsDraft) so the editors
	// can review imported research data in place. Never used in production.
	Preview
)

// Workflows lists the workflow states a visibility admits.
func (v Visibility) Workflows() []domain.Workflow {
	switch v {
	case AllStates:
		return domain.Workflows
	case Preview:
		return []domain.Workflow{domain.WfDraft, domain.WfInEdit, domain.WfInReview, domain.WfApproved, domain.WfPublished}
	default:
		return []domain.Workflow{domain.WfPublished}
	}
}

// Admits reports whether an item in workflow w is visible.
// Bare reports whether v also returns poems without a text. Only the office
// does: a title alone is no poem to a visitor, on staging neither (Ganjali
// 25.12).
func (v Visibility) Bare() bool { return v == AllStates }

func (v Visibility) Admits(w domain.Workflow) bool { return slices.Contains(v.Workflows(), w) }

// Cursor marks the last item of a page for keyset pagination: the next page
// starts strictly after (Key, ID) in (sort key, id) order.
type Cursor struct {
	Key string `json:"k"`
	ID  string `json:"i"`
}

// Query selects items of one collection.
type Query struct {
	// Filters are equality filters by field name; an item matches when every
	// named field contains the given value. Field names are per collection
	// (see Collection.Fields).
	Filters map[string]string
	// Text is a folded search string (search.Fold); every word must occur in
	// the item's searchable text.
	Text string
	// Facets lists the fields to count values for. Each facet is counted with
	// every filter applied except its own.
	Facets []string
	// Limit is the page size; 0 means no limit.
	Limit int
	// After continues from a previous page.
	After *Cursor
	// Visibility defaults to PublicOnly.
	Visibility Visibility
}

// FacetValue is one value of a facet with the number of matching items.
type FacetValue struct {
	Value string `json:"value"`
	Count int    `json:"count"`
}

// Page is one page of a list.
type Page[T any] struct {
	Items  []T
	Total  int
	Facets map[string][]FacetValue
	Next   *Cursor
}

// Collection reads one content type.
type Collection[T any] interface {
	// List returns a page in (sort key, id) order.
	List(ctx context.Context, q Query) (Page[T], error)
	// BySlug returns one item or ErrNotFound.
	BySlug(ctx context.Context, slug string, v Visibility) (T, error)
	// ByIDs returns the visible items among ids, in the order of ids.
	ByIDs(ctx context.Context, ids []string, v Visibility) ([]T, error)
	// Neighbours returns the items before and after slug in list order,
	// wrapping around; both are zero values when the collection has one item.
	Neighbours(ctx context.Context, slug string, v Visibility) (prev, next T, err error)
	// Fields lists the filterable and facetable field names.
	Fields() []string
}

// RelationQuery selects relations; empty fields match anything.
type RelationQuery struct {
	From *domain.Ref
	To   *domain.Ref
	// FromAny and ToAny select the relations of many items of one kind at
	// once: a list needs one query for all its cards.
	FromAny Refs
	ToAny   Refs
	Types   []domain.RelationType
}

// PlaceNode is a place in the tree of places.
type PlaceNode struct {
	ID       string
	Slug     string
	Name     string
	Level    domain.PlaceLevel
	ParentID *string
}

// Refs names items of one kind; the zero value matches anything, a kind
// without ids nothing.
type Refs struct {
	Kind domain.Kind
	IDs  []string
}

// Ends returns both ends of q as refs, one item or many.
func (q RelationQuery) Ends() (from, to Refs) {
	from, to = q.FromAny, q.ToAny
	if q.From != nil {
		from = Refs{Kind: q.From.Kind, IDs: []string{q.From.ID}}
	}
	if q.To != nil {
		to = Refs{Kind: q.To.Kind, IDs: []string{q.To.ID}}
	}
	return from, to
}

// Admits reports whether r names ref.
func (r Refs) Admits(ref domain.Ref) bool {
	return r.Kind == "" || r.Kind == ref.Kind && slices.Contains(r.IDs, ref.ID)
}

// Store is the read side of the content store.
type Store interface {
	Ashiqs() Collection[domain.Ashiq]
	Havas() Collection[domain.Hava]
	Poems() Collection[domain.Poem]
	Publications() Collection[domain.Publication]
	Media() Collection[domain.MediaAsset]
	Notations() Collection[domain.Notation]
	Places() Collection[domain.Place]
	Archive() Collection[domain.ArchiveItem]
	Lessons() Collection[domain.Lesson]
	News() Collection[domain.News]
	Pages() Collection[domain.Page]
	Sources() Collection[domain.Source]
	Glossary() Collection[domain.GlossaryTerm]
	Instruments() Collection[domain.Instrument]
	Images() Collection[domain.Image]

	// Totals counts the visible items of each kind; a kind without any is 0.
	Totals(ctx context.Context, kinds []domain.Kind, v Visibility) (map[domain.Kind]int, error)
	// PlaceTree returns what the chain «village, rayon, mahal» needs of every
	// visible place.
	PlaceTree(ctx context.Context, v Visibility) ([]PlaceNode, error)
	Relations(ctx context.Context, q RelationQuery) ([]domain.Relation, error)
	Taxonomies(ctx context.Context, kind domain.TaxonomyKind) ([]domain.Taxonomy, error)
	Featured(ctx context.Context) (domain.Featured, error)
	AshiqWeeks(ctx context.Context) (domain.AshiqWeeks, error)
	// SetAshiqWeek records the choice of the rotation; a pinned week stays.
	SetAshiqWeek(ctx context.Context, week, ashiqID string) error
	// Ping reports whether the store is reachable (used by /ready).
	Ping(ctx context.Context) error
}

// Dataset is a complete set of content, as the seed provides it and as
// contract tests load it into an adapter.
type Dataset struct {
	Taxonomies   []domain.Taxonomy
	Places       []domain.Place
	Ashiqs       []domain.Ashiq
	Havas        []domain.Hava
	Poems        []domain.Poem
	Publications []domain.Publication
	Media        []domain.MediaAsset
	Notations    []domain.Notation
	Archive      []domain.ArchiveItem
	Lessons      []domain.Lesson
	News         []domain.News
	Pages        []domain.Page
	Sources      []domain.Source
	Glossary     []domain.GlossaryTerm
	Instruments  []domain.Instrument
	Images       []domain.Image
	Relations    []domain.Relation
	Featured     domain.Featured
}
