package cmstest

import (
	"context"
	"slices"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

var _ cms.Teamwork = (*Repo)(nil)

type comment struct {
	cms.Comment
	ref      domain.Ref
	mentions []string
}

// Comments implements cms.Teamwork.
func (r *Repo) Comments(_ context.Context, ref domain.Ref) ([]cms.Comment, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := []cms.Comment{}
	for _, c := range r.comments {
		if c.ref == ref {
			out = append(out, c.Comment)
		}
	}
	return out, nil
}

// AddComment implements cms.Teamwork.
func (r *Repo) AddComment(_ context.Context, ref domain.Ref, c cms.Comment, mentions []string) (string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	c.ID = r.id()
	r.comments = append(r.comments, comment{c, ref, mentions})
	return c.ID, nil
}

// Comment implements cms.Teamwork.
func (r *Repo) Comment(_ context.Context, id string) (domain.Ref, cms.Comment, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, c := range r.comments {
		if c.ID == id {
			return c.ref, c.Comment, nil
		}
	}
	return domain.Ref{}, cms.Comment{}, cms.ErrNotFound
}

// ResolveComment implements cms.Teamwork.
func (r *Repo) ResolveComment(_ context.Context, id string, at *time.Time, by string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for i := range r.comments {
		if r.comments[i].ID == id {
			r.comments[i].ResolvedAt, r.comments[i].ResolvedBy = at, by
		}
	}
	return nil
}

// DeleteComment implements cms.Teamwork.
func (r *Repo) DeleteComment(_ context.Context, id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.comments = slices.DeleteFunc(r.comments, func(c comment) bool { return c.ID == id || (c.ParentID != nil && *c.ParentID == id) })
	return nil
}

// Mentions implements cms.Teamwork.
func (r *Repo) Mentions(_ context.Context, userID string) ([]cms.Comment, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := []cms.Comment{}
	for _, c := range r.comments {
		if c.ResolvedAt == nil && slices.Contains(c.mentions, userID) {
			c.Kind, c.ItemID = c.ref.Kind, c.ref.ID
			out = append(out, c.Comment)
		}
	}
	return out, nil
}

// OpenComments implements cms.Teamwork.
func (r *Repo) OpenComments(_ context.Context, refs []domain.Ref) (map[domain.Ref]int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := map[domain.Ref]int{}
	for _, c := range r.comments {
		if c.ResolvedAt == nil && c.ParentID == nil && slices.Contains(refs, c.ref) {
			out[c.ref]++
		}
	}
	return out, nil
}

// Plan implements cms.Teamwork.
func (r *Repo) Plan(_ context.Context, ref domain.Ref) (*cms.Plan, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if p, ok := r.plans[ref]; ok {
		return &p, nil
	}
	return nil, nil
}

// PutPlan implements cms.Teamwork.
func (r *Repo) PutPlan(_ context.Context, ref domain.Ref, at time.Time, userID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.plans == nil {
		r.plans = map[domain.Ref]cms.Plan{}
	}
	r.plans[ref] = cms.Plan{At: at, UserID: userID}
	return nil
}

// DropPlan implements cms.Teamwork.
func (r *Repo) DropPlan(_ context.Context, ref domain.Ref) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.plans, ref)
	return nil
}

// DuePlans implements cms.Teamwork.
func (r *Repo) DuePlans(_ context.Context, now time.Time) ([]cms.DuePlan, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var out []cms.DuePlan
	for ref, p := range r.plans {
		if !p.At.After(now) {
			out = append(out, cms.DuePlan{Ref: ref, Plan: p})
		}
	}
	return out, nil
}
