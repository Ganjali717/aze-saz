// Package uploadstest is an in-memory uploads.Repo for tests.
package uploadstest

import (
	"context"
	"fmt"
	"sync"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/uploads"
)

// Repo keeps the uploads in order.
type Repo struct {
	mu   sync.Mutex
	next int
	rows []uploads.Upload
}

var _ uploads.Repo = (*Repo)(nil)

func (r *Repo) Insert(_ context.Context, u uploads.Upload) (string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.next++
	u.ID = fmt.Sprintf("00000000-0000-4000-8000-%012d", r.next)
	r.rows = append(r.rows, u)
	return u.ID, nil
}

func (r *Repo) where(ok func(uploads.Upload) bool) []uploads.Upload {
	r.mu.Lock()
	defer r.mu.Unlock()
	var out []uploads.Upload
	for _, u := range r.rows {
		if ok(u) {
			out = append(out, u)
		}
	}
	return out
}

func (r *Repo) Get(_ context.Context, id, userID string) (uploads.Upload, error) {
	if l := r.where(func(u uploads.Upload) bool { return u.ID == id && u.UserID == userID }); len(l) == 1 {
		return l[0], nil
	}
	return uploads.Upload{}, uploads.ErrNotFound
}

func (r *Repo) List(_ context.Context, userID string) ([]uploads.Upload, error) {
	return r.where(func(u uploads.Upload) bool { return u.UserID == userID }), nil
}

func (r *Repo) Stale(_ context.Context, before time.Time) ([]uploads.Upload, error) {
	return r.where(func(u uploads.Upload) bool { return u.CreatedAt.Before(before) }), nil
}

func (r *Repo) SetMedia(_ context.Context, id, mediaID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for i := range r.rows {
		if r.rows[i].ID == id {
			r.rows[i].MediaID = mediaID
		}
	}
	return nil
}

func (r *Repo) Delete(_ context.Context, id string) error {
	keep := r.where(func(u uploads.Upload) bool { return u.ID != id })
	r.mu.Lock()
	defer r.mu.Unlock()
	r.rows = keep
	return nil
}
