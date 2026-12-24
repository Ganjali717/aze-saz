package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres/db"
)

var _ cms.Teamwork = (*CMS)(nil)

func str(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

// Comments implements cms.Teamwork.
func (c *CMS) Comments(ctx context.Context, ref domain.Ref) ([]cms.Comment, error) {
	rows, err := c.q.Comments(ctx, db.CommentsParams{Kind: string(ref.Kind), ItemID: ref.ID})
	if err != nil {
		return nil, err
	}
	out := make([]cms.Comment, len(rows))
	for i, r := range rows {
		out[i] = cms.Comment{ID: r.ID, ParentID: r.ParentID, AuthorID: str(r.AuthorID), AuthorEmail: r.AuthorEmail, Field: r.Field,
			Quote: r.Quote, Body: r.Body, ResolvedAt: r.ResolvedAt, ResolvedBy: r.ResolvedBy, CreatedAt: r.CreatedAt}
	}
	return out, nil
}

// AddComment implements cms.Teamwork.
func (c *CMS) AddComment(ctx context.Context, ref domain.Ref, x cms.Comment, mentions []string) (string, error) {
	return c.q.AddComment(ctx, db.AddCommentParams{Kind: string(ref.Kind), ItemID: ref.ID, ParentID: x.ParentID, AuthorID: &x.AuthorID,
		AuthorEmail: x.AuthorEmail, Field: x.Field, Quote: x.Quote, Body: x.Body, Mentions: mentions, CreatedAt: x.CreatedAt})
}

// Comment implements cms.Teamwork.
func (c *CMS) Comment(ctx context.Context, id string) (domain.Ref, cms.Comment, error) {
	r, err := c.q.Comment(ctx, id)
	if err != nil {
		return domain.Ref{}, cms.Comment{}, notFound(err)
	}
	return domain.Ref{Kind: domain.Kind(r.Kind), ID: r.ItemID}, cms.Comment{ID: id, ParentID: r.ParentID, AuthorID: str(r.AuthorID)}, nil
}

// ResolveComment implements cms.Teamwork.
func (c *CMS) ResolveComment(ctx context.Context, id string, at *time.Time, by string) error {
	return c.q.ResolveComment(ctx, db.ResolveCommentParams{ID: id, ResolvedAt: at, ResolvedBy: by})
}

// DeleteComment implements cms.Teamwork.
func (c *CMS) DeleteComment(ctx context.Context, id string) error { return c.q.DeleteComment(ctx, id) }

// Mentions implements cms.Teamwork.
func (c *CMS) Mentions(ctx context.Context, userID string) ([]cms.Comment, error) {
	rows, err := c.q.Mentions(ctx, userID)
	if err != nil {
		return nil, err
	}
	out := make([]cms.Comment, len(rows))
	for i, r := range rows {
		out[i] = cms.Comment{ID: r.ID, Kind: domain.Kind(r.Kind), ItemID: r.ItemID, AuthorEmail: r.AuthorEmail, Field: r.Field,
			Quote: r.Quote, Body: r.Body, CreatedAt: r.CreatedAt}
	}
	return out, nil
}

// OpenComments implements cms.Teamwork.
func (c *CMS) OpenComments(ctx context.Context, refs []domain.Ref) (map[domain.Ref]int, error) {
	p := db.OpenCommentsParams{}
	for _, r := range refs {
		p.Kinds, p.Ids = append(p.Kinds, string(r.Kind)), append(p.Ids, r.ID)
	}
	rows, err := c.q.OpenComments(ctx, p)
	if err != nil {
		return nil, err
	}
	out := map[domain.Ref]int{}
	for _, r := range rows {
		out[domain.Ref{Kind: domain.Kind(r.Kind), ID: r.ItemID}] = int(r.N)
	}
	return out, nil
}

// Plan implements cms.Teamwork.
func (c *CMS) Plan(ctx context.Context, ref domain.Ref) (*cms.Plan, error) {
	r, err := c.q.Plan(ctx, db.PlanParams{Kind: string(ref.Kind), ID: ref.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &cms.Plan{At: r.PublishAt, UserID: r.UserID, Email: r.Email}, nil
}

// PutPlan implements cms.Teamwork.
func (c *CMS) PutPlan(ctx context.Context, ref domain.Ref, at time.Time, userID string) error {
	return c.q.PutPlan(ctx, db.PutPlanParams{Kind: string(ref.Kind), ID: ref.ID, PublishAt: at, UserID: userID})
}

// DropPlan implements cms.Teamwork.
func (c *CMS) DropPlan(ctx context.Context, ref domain.Ref) error {
	return c.q.DropPlan(ctx, db.DropPlanParams{Kind: string(ref.Kind), ID: ref.ID})
}

// DuePlans implements cms.Teamwork.
func (c *CMS) DuePlans(ctx context.Context, now time.Time) ([]cms.DuePlan, error) {
	rows, err := c.q.DuePlans(ctx, now)
	if err != nil {
		return nil, err
	}
	out := make([]cms.DuePlan, len(rows))
	for i, r := range rows {
		out[i] = cms.DuePlan{Ref: domain.Ref{Kind: domain.Kind(r.Kind), ID: r.ID}, Plan: cms.Plan{At: r.PublishAt, UserID: r.UserID}}
	}
	return out, nil
}
