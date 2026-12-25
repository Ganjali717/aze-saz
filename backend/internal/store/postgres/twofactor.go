package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres/db"
)

// AddEnrolment implements cms.SecondFactor.
func (c *CMS) AddEnrolment(ctx context.Context, e cms.Enrolment) error {
	return pgx.BeginFunc(ctx, c.pool, func(tx pgx.Tx) error {
		q := c.q.WithTx(tx)
		if err := q.DropEnrolments(ctx, e.UserID); err != nil {
			return err
		}
		return q.AddEnrolment(ctx, db.AddEnrolmentParams{TokenHash: e.TokenHash, UserID: e.UserID, TotpSecret: e.TOTPSealed, CreatedAt: e.CreatedAt, ExpiresAt: e.ExpiresAt})
	})
}

// Enrolment implements cms.SecondFactor.
func (c *CMS) Enrolment(ctx context.Context, h []byte) (cms.Enrolment, error) {
	r, err := c.q.Enrolment(ctx, h)
	if err != nil {
		return cms.Enrolment{}, notFound(err)
	}
	return cms.Enrolment{TokenHash: r.TokenHash, UserID: r.UserID, TOTPSealed: r.TotpSecret, Failures: int(r.Failures), CreatedAt: r.CreatedAt, ExpiresAt: r.ExpiresAt}, nil
}

// EnrolmentFailed implements cms.SecondFactor.
func (c *CMS) EnrolmentFailed(ctx context.Context, h []byte) error {
	return c.q.EnrolmentFailed(ctx, h)
}

// ConfirmEnrolment implements cms.SecondFactor.
func (c *CMS) ConfirmEnrolment(ctx context.Context, h []byte, step int64, codes [][]byte, at time.Time) error {
	return pgx.BeginFunc(ctx, c.pool, func(tx pgx.Tx) error {
		q := c.q.WithTx(tx)
		// Taken first: of two tabs with the same code one gets it.
		r, err := q.TakeEnrolment(ctx, h)
		if err != nil {
			return notFound(err)
		}
		n, err := q.ConfirmTOTP(ctx, db.ConfirmTOTPParams{ID: r.UserID, TotpSecret: r.TotpSecret, Step: step, At: &at})
		if err != nil {
			return err
		}
		if n == 0 {
			return cms.ErrNotFound
		}
		if err := q.DropRecoveryCodes(ctx, r.UserID); err != nil {
			return err
		}
		return q.AddRecoveryCodes(ctx, db.AddRecoveryCodesParams{UserID: r.UserID, Hashes: codes})
	})
}

// SetRecoveryCodes implements cms.SecondFactor.
func (c *CMS) SetRecoveryCodes(ctx context.Context, userID string, codes [][]byte) error {
	return pgx.BeginFunc(ctx, c.pool, func(tx pgx.Tx) error {
		q := c.q.WithTx(tx)
		if err := q.DropRecoveryCodes(ctx, userID); err != nil {
			return err
		}
		return q.AddRecoveryCodes(ctx, db.AddRecoveryCodesParams{UserID: userID, Hashes: codes})
	})
}

// UseRecoveryCode implements cms.SecondFactor.
func (c *CMS) UseRecoveryCode(ctx context.Context, userID string, code []byte, at time.Time) (bool, error) {
	n, err := c.q.UseRecoveryCode(ctx, db.UseRecoveryCodeParams{UserID: userID, CodeHash: code, At: &at})
	return n == 1, err
}

// RecoveryCodesLeft implements cms.SecondFactor.
func (c *CMS) RecoveryCodesLeft(ctx context.Context, userID string) (int, error) {
	n, err := c.q.RecoveryCodesLeft(ctx, userID)
	return int(n), err
}
