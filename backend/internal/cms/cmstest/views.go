package cmstest

import (
	"context"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
)

var _ cms.Views = (*Repo)(nil)

// Views implements cms.Views.
func (r *Repo) Views(_ context.Context, userID string) ([]cms.View, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]cms.View{}, r.views[userID]...), nil
}

// AddView implements cms.Views.
func (r *Repo) AddView(_ context.Context, userID string, v cms.View) (string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, x := range r.views[userID] {
		if x.Name == v.Name {
			return "", cms.ErrConflict
		}
	}
	v.ID = r.id()
	r.views[userID] = append(r.views[userID], v)
	return v.ID, nil
}

// DeleteView implements cms.Views.
func (r *Repo) DeleteView(_ context.Context, userID, id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for i, x := range r.views[userID] {
		if x.ID == id {
			r.views[userID] = append(r.views[userID][:i:i], r.views[userID][i+1:]...)
			return nil
		}
	}
	return cms.ErrNotFound
}
