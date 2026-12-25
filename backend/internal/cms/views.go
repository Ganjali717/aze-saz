package cms

import (
	"context"
	"fmt"
	"net/url"
	"slices"
	"strings"
	"unicode/utf8"
)

// View is a saved filter of the materials list («★ Görünüşlər»). Editors
// see only their own.
type View struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Query string `json:"query"` // "kind=poem&workflow=in_review"
}

// Views stores the saved views of editors.
type Views interface {
	Views(ctx context.Context, userID string) ([]View, error)
	AddView(ctx context.Context, userID string, v View) (string, error) // ErrConflict: the name is taken
	DeleteView(ctx context.Context, userID, id string) error            // ErrNotFound: not there or not theirs
}

// SetViews turns on saved views.
func (s *Service) SetViews(v Views) { s.views = v }

const (
	maxViews    = 30
	maxViewName = 60
)

var viewKeys = []string{"kind", "workflow", "assignee", "source", "tag", "text", "q", "sort"}

func (s *Service) viewsOK(p Principal) error {
	if s.views == nil {
		return ErrUnavailable
	}
	return Require(p, ActRead)
}

// ListViews lists the editor's own views.
func (s *Service) ListViews(ctx context.Context, p Principal) ([]View, error) {
	if err := s.viewsOK(p); err != nil {
		return nil, err
	}
	return s.views.Views(ctx, p.UserID)
}

// SaveView adds a view. The filter is checked like the list's own.
func (s *Service) SaveView(ctx context.Context, p Principal, v View) (View, error) {
	if err := s.viewsOK(p); err != nil {
		return View{}, err
	}
	v.Name = strings.Join(strings.Fields(v.Name), " ")
	if n := utf8.RuneCountInString(v.Name); n == 0 || n > maxViewName || strings.ContainsAny(v.Name, "<>") {
		return View{}, ValidationError{fmt.Sprintf("name: 1–%d characters, no < >", maxViewName)}
	}
	q, err := url.ParseQuery(v.Query)
	if err != nil || len(v.Query) > 600 {
		return View{}, ValidationError{"invalid query"}
	}
	for k := range q {
		if !slices.Contains(viewKeys, k) {
			return View{}, ValidationError{"invalid query"}
		}
	}
	if _, err := normList(p, ListParamsOf(q)); err != nil {
		return View{}, err
	}
	have, err := s.views.Views(ctx, p.UserID)
	if err != nil {
		return View{}, err
	}
	if len(have) >= maxViews {
		return View{}, ValidationError{fmt.Sprintf("at most %d views", maxViews)}
	}
	if v.ID, err = s.views.AddView(ctx, p.UserID, v); err != nil {
		return View{}, err
	}
	return v, s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "view_saved",
		Diff: map[string]any{"name": v.Name, "query": v.Query}})
}

// DeleteView removes one of the editor's own views.
func (s *Service) DeleteView(ctx context.Context, p Principal, id string) error {
	if err := s.viewsOK(p); err != nil {
		return err
	}
	if !uuidRe.MatchString(id) {
		return ErrNotFound
	}
	if err := s.views.DeleteView(ctx, p.UserID, id); err != nil {
		return err
	}
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "view_deleted"})
}
