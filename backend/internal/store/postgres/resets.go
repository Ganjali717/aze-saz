package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres/db"
)

// ResetsSince implements cms.Resets.
func (c *CMS) ResetsSince(ctx context.Context, userID string, since time.Time) (int, error) {
	n, err := c.q.CountResets(ctx, db.CountResetsParams{UserID: userID, Since: since})
	return int(n), err
}

// AddReset implements cms.Resets.
func (c *CMS) AddReset(ctx context.Context, r cms.Reset) error {
	return pgx.BeginFunc(ctx, c.pool, func(tx pgx.Tx) error {
		q := c.q.WithTx(tx)
		if err := q.CloseResets(ctx, db.CloseResetsParams{UserID: r.UserID, At: &r.CreatedAt}); err != nil {
			return err
		}
		return q.AddReset(ctx, db.AddResetParams{TokenHash: r.TokenHash, UserID: r.UserID, CreatedAt: r.CreatedAt, ExpiresAt: r.ExpiresAt})
	})
}

// Reset implements cms.Resets.
func (c *CMS) Reset(ctx context.Context, h []byte) (cms.Reset, error) {
	r, err := c.q.PasswordReset(ctx, h)
	if err != nil {
		return cms.Reset{}, notFound(err)
	}
	return cms.Reset{TokenHash: r.TokenHash, UserID: r.UserID, Failures: int(r.Failures), CreatedAt: r.CreatedAt, ExpiresAt: r.ExpiresAt, ClosedAt: r.ClosedAt}, nil
}

// ResetFailed implements cms.Resets.
func (c *CMS) ResetFailed(ctx context.Context, h []byte) error { return c.q.ResetFailed(ctx, h) }

// CloseResets implements cms.Resets.
func (c *CMS) CloseResets(ctx context.Context, userID string, at time.Time) error {
	return c.q.CloseResets(ctx, db.CloseResetsParams{UserID: userID, At: &at})
}

// UseReset implements cms.Resets.
func (c *CMS) UseReset(ctx context.Context, h []byte, passwordHash string, at time.Time) error {
	return pgx.BeginFunc(ctx, c.pool, func(tx pgx.Tx) error {
		q := c.q.WithTx(tx)
		id, err := q.TakeReset(ctx, db.TakeResetParams{TokenHash: h, At: &at})
		if err != nil {
			return notFound(err)
		}
		if err := one(q.SetPasswordByID(ctx, db.SetPasswordByIDParams{ID: id, PasswordHash: passwordHash})); err != nil {
			return err
		}
		if err := q.DropEnrolments(ctx, id); err != nil {
			return err
		}
		return q.DeleteUserSessions(ctx, id)
	})
}
