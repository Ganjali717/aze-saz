package cms

import (
	"context"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
)

// ItemSummary is a row of the CMS list.
type ItemSummary struct {
	Kind         domain.Kind         `json:"kind"`
	ID           string              `json:"id"`
	Slug         string              `json:"slug"`
	Title        string              `json:"title"`
	Workflow     domain.Workflow     `json:"workflow"`
	SourceStatus domain.SourceStatus `json:"sourceStatus"`
	Rights       domain.Rights       `json:"rights"`
	IsSample     bool                `json:"isSample"`
	UpdatedAt    time.Time           `json:"updatedAt"`
	StageAt      time.Time           `json:"stageAt"` // came to this workflow state
	Assignee     *Person             `json:"assignee"`
	Tags         []string            `json:"tags"`
	Readiness
	Detail Detail `json:"detail"`
	// For the export only.
	SourceIDs []string       `json:"-"`
	Unknown   []string       `json:"-"`
	Fields    map[string]any `json:"-"`
}

// Detail is what the second line of a list row shows for some kinds.
type Detail struct {
	Author      string `json:"author,omitempty"` // poem
	Genre       string `json:"genre,omitempty"`  // poem
	Level       string `json:"level,omitempty"`  // place
	MediaKind   string `json:"mediaKind,omitempty"`
	DurationSec int    `json:"durationSec,omitempty"`
	YouTube     bool   `json:"youtube,omitempty"`
	// FileError: why the last upload of a media item came to nothing.
	FileError string `json:"fileError,omitempty"`
}

// Person is an editor as other editors see them.
type Person struct {
	ID    string `json:"id"`
	Email string `json:"email"`
	Role  Role   `json:"role,omitempty"`
	// Name as the editor gave it; "" until then.
	Name   string `json:"name,omitempty"`
	Avatar bool   `json:"avatar,omitempty"`
}

// Work is the editorial work on an item: who is responsible, and tags.
type Work struct {
	Assignee *Person  `json:"assignee"`
	Tags     []string `json:"tags"`
}

// Values of ListParams.Assignee and Source besides an id or a status.
const (
	FilterNone = "none"
	FilterAny  = "any"
	FilterMe   = "me"
)

// ListParams filters the CMS list; zero values match everything.
type ListParams struct {
	Kind     domain.Kind
	Workflow domain.Workflow
	Assignee string // editor id, "me" or "none"
	Source   string // a source status, "any" (has sources) or "none"
	Tag      string
	NoText   bool // only poems of which the text is still to be entered
	Text     string
	ByTitle  bool // default: newest change first
	After    *ListCursor
	// StageBefore: in their stage since before this hour; zero = all.
	StageBefore time.Time
	Limit       int
	Offset      int
	// RefsOnly: kind and id are enough (an action on all of the filter).
	RefsOnly bool
	// Kinds is set by the service: the kinds the CMS edits.
	Kinds []domain.Kind
}

// ListCursor is the last row of a page.
type ListCursor struct {
	At   time.Time   `json:"a"`
	Key  string      `json:"k"`
	Kind domain.Kind `json:"n"`
	ID   string      `json:"i"`
}

// ItemPage is a page of the list. Counts (items per kind under the same
// filter, whatever Kind says) come with the first page only.
type ItemPage struct {
	Items  []ItemSummary
	Next   *ListCursor
	Counts map[domain.Kind]int
}

// ListParamsOf reads the filter from a query string (the list, its export
// and saved views use one format).
func ListParamsOf(q url.Values) ListParams {
	return ListParams{Kind: domain.Kind(q.Get("kind")), Workflow: domain.Workflow(q.Get("workflow")), Assignee: q.Get("assignee"),
		Source: q.Get("source"), Tag: q.Get("tag"), NoText: q.Get("text") == "none", Text: q.Get("q"), ByTitle: q.Get("sort") == "title"}
}

var uuidRe = regexp.MustCompile(`^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$`)

// normList checks and completes the filter.
func normList(p Principal, lp ListParams) (ListParams, error) {
	if lp.Kind != "" && !slices.Contains(EditableKinds, lp.Kind) {
		return lp, ValidationError{"unknown kind"}
	}
	if lp.Workflow != "" && !slices.Contains(domain.Workflows, lp.Workflow) {
		return lp, ValidationError{"unknown workflow"}
	}
	if lp.Assignee == FilterMe {
		lp.Assignee = p.UserID
	}
	if lp.Assignee != "" && lp.Assignee != FilterNone && !uuidRe.MatchString(lp.Assignee) {
		return lp, ValidationError{"unknown editor"}
	}
	if lp.Source != "" && lp.Source != FilterNone && lp.Source != FilterAny && !slices.Contains(domain.SourceStatuses, domain.SourceStatus(lp.Source)) {
		return lp, ValidationError{"unknown sourceStatus"}
	}
	if len(lp.Text) > 200 || len(lp.Tag) > 200 {
		return lp, ValidationError{"query too long"}
	}
	if lp.Limit <= 0 || lp.Limit > 100 {
		lp.Limit = 50
	}
	lp.Text = search.Fold(lp.Text)
	lp.Kinds = EditableKinds
	return lp, nil
}

// List returns a page of the CMS list (every workflow state).
func (s *Service) List(ctx context.Context, p Principal, lp ListParams) (ItemPage, error) {
	if err := Require(p, ActRead); err != nil {
		return ItemPage{}, err
	}
	if err := s.contentOK(); err != nil {
		return ItemPage{}, err
	}
	lp, err := normList(p, lp)
	if err != nil {
		return ItemPage{}, err
	}
	return s.content.List(ctx, lp)
}

// refsOf lists everything under a filter of the list, as in its address.
func (s *Service) refsOf(ctx context.Context, p Principal, filter string) ([]domain.Ref, error) {
	q, err := url.ParseQuery(filter)
	if err != nil {
		return nil, ValidationError{"invalid filter"}
	}
	lp, err := normList(p, ListParamsOf(q))
	if err != nil {
		return nil, err
	}
	lp.Limit, lp.RefsOnly = MaxAll, true
	page, err := s.content.List(ctx, lp)
	if err != nil {
		return nil, err
	}
	if page.Next != nil {
		return nil, ValidationError{tooMany}
	}
	refs := make([]domain.Ref, len(page.Items))
	for i, it := range page.Items {
		refs[i] = domain.Ref{Kind: it.Kind, ID: it.ID}
	}
	return refs, nil
}

var tooMany = "at most " + strconv.Itoa(MaxAll) + " items at once"

// Editors lists the active editors: who an item can be assigned to.
func (s *Service) Editors(ctx context.Context, p Principal) ([]Person, error) {
	if err := Require(p, ActRead); err != nil {
		return nil, err
	}
	users, err := s.acc.ListUsers(ctx)
	if err != nil {
		return nil, err
	}
	if users, err = s.named(ctx, users); err != nil {
		return nil, err
	}
	out := []Person{}
	for _, u := range users {
		if u.Active {
			out = append(out, Person{ID: u.ID, Email: u.Email, Role: u.Role, Name: u.Name, Avatar: u.Avatar})
		}
	}
	slices.SortFunc(out, func(a, b Person) int { return strings.Compare(a.Email, b.Email) })
	return out, nil
}

// Tags lists the tags in use.
func (s *Service) Tags(ctx context.Context, p Principal) ([]string, error) {
	if err := Require(p, ActRead); err != nil {
		return nil, err
	}
	if err := s.contentOK(); err != nil {
		return nil, err
	}
	return s.content.Tags(ctx)
}
