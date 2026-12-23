package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres/db"
)

var _ cms.TeamStore = (*CMS)(nil)

// Profiles implements cms.TeamStore.
func (c *CMS) Profiles(ctx context.Context) (map[string]cms.Profile, error) {
	rows, err := c.q.Profiles(ctx)
	if err != nil {
		return nil, err
	}
	out := map[string]cms.Profile{}
	for _, r := range rows {
		out[r.UserID] = cms.Profile{Name: r.Name, HasAvatar: r.HasAvatar, UpdatedAt: r.UpdatedAt}
	}
	return out, nil
}

// SetProfileName implements cms.TeamStore.
func (c *CMS) SetProfileName(ctx context.Context, userID, name string, at time.Time) error {
	return conflict(c.q.SetProfileName(ctx, db.SetProfileNameParams{UserID: userID, Name: name, At: at}))
}

// SetAvatar implements cms.TeamStore.
func (c *CMS) SetAvatar(ctx context.Context, userID string, jpeg []byte, at time.Time) error {
	return conflict(c.q.SetAvatar(ctx, db.SetAvatarParams{UserID: userID, Avatar: jpeg, At: at}))
}

// noID: an id that is not a UUID names nothing.
func noID(err error) error {
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "22P02" {
		return cms.ErrNotFound
	}
	return notFound(err)
}

// Avatar implements cms.TeamStore.
func (c *CMS) Avatar(ctx context.Context, userID string) ([]byte, error) {
	b, err := c.q.Avatar(ctx, userID)
	return b, noID(err)
}

// Sessions implements cms.TeamStore.
func (c *CMS) Sessions(ctx context.Context, userID string) ([]cms.SessionInfo, error) {
	rows, err := c.q.UserSessions(ctx, userID)
	if err != nil {
		return nil, err
	}
	out := make([]cms.SessionInfo, len(rows))
	for i, r := range rows {
		out[i] = cms.SessionInfo{ID: r.ID, Agent: r.Agent, CreatedAt: r.CreatedAt, LastSeenAt: r.LastSeenAt, TokenHash: r.TokenHash}
	}
	return out, nil
}

// NameSession implements cms.TeamStore.
func (c *CMS) NameSession(ctx context.Context, tokenHash []byte, agent string) error {
	return c.q.NameSession(ctx, db.NameSessionParams{Agent: agent, TokenHash: tokenHash})
}

func one(n int64, err error) error {
	if err != nil {
		return noID(err)
	}
	if n == 0 {
		return cms.ErrNotFound
	}
	return nil
}

// EndSession implements cms.TeamStore.
func (c *CMS) EndSession(ctx context.Context, userID, id string) error {
	return one(c.q.DeleteUserSession(ctx, db.DeleteUserSessionParams{ID: id, UserID: userID}))
}

// EndOtherSessions implements cms.TeamStore.
func (c *CMS) EndOtherSessions(ctx context.Context, userID string, keep []byte) error {
	return c.q.DeleteOtherSessions(ctx, db.DeleteOtherSessionsParams{UserID: userID, Keep: keep})
}

// AddLink implements cms.TeamStore.
func (c *CMS) AddLink(ctx context.Context, l cms.TeamLink) error {
	return pgx.BeginFunc(ctx, c.pool, func(tx pgx.Tx) error {
		q := c.q.WithTx(tx)
		if err := q.DropTeamLinks(ctx, db.DropTeamLinksParams{Email: l.Email, Kind: string(l.Kind)}); err != nil {
			return err
		}
		var user *string
		if l.UserID != "" {
			user = &l.UserID
		}
		_, err := q.AddTeamLink(ctx, db.AddTeamLinkParams{TokenHash: l.TokenHash, Kind: string(l.Kind), Email: l.Email, Name: l.Name,
			Role: string(l.Role), UserID: user, CreatedAt: l.CreatedAt, ExpiresAt: l.ExpiresAt})
		return conflict(err)
	})
}

// Link implements cms.TeamStore.
func (c *CMS) Link(ctx context.Context, tokenHash []byte) (cms.TeamLink, error) {
	r, err := c.q.TeamLink(ctx, tokenHash)
	if err != nil {
		return cms.TeamLink{}, notFound(err)
	}
	return cms.TeamLink{ID: r.ID, TokenHash: r.TokenHash, Kind: cms.LinkKind(r.Kind), Email: r.Email, Name: r.Name, Role: cms.Role(r.Role), UserID: str(r.UserID),
		TOTPSealed: r.TotpSecret, Failures: int(r.Failures), CreatedAt: r.CreatedAt, ExpiresAt: r.ExpiresAt, UsedAt: r.UsedAt}, nil
}

// OpenInvites implements cms.TeamStore.
func (c *CMS) OpenInvites(ctx context.Context) ([]cms.Invite, error) {
	rows, err := c.q.OpenInvites(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]cms.Invite, len(rows))
	for i, r := range rows {
		out[i] = cms.Invite{ID: r.ID, Email: r.Email, Name: r.Name, Role: cms.Role(r.Role), CreatedAt: r.CreatedAt, ExpiresAt: r.ExpiresAt}
	}
	return out, nil
}

// DropInvite implements cms.TeamStore.
func (c *CMS) DropInvite(ctx context.Context, id string) error { return one(c.q.DeleteInvite(ctx, id)) }

// SetLinkSecret implements cms.TeamStore.
func (c *CMS) SetLinkSecret(ctx context.Context, id string, sealed []byte) error {
	return c.q.SetLinkSecret(ctx, db.SetLinkSecretParams{TotpSecret: sealed, ID: id})
}

// LinkFailed implements cms.TeamStore.
func (c *CMS) LinkFailed(ctx context.Context, id string) error { return c.q.LinkFailed(ctx, id) }

// UseLink implements cms.TeamStore.
func (c *CMS) UseLink(ctx context.Context, id string, at time.Time) error {
	return one(c.q.UseLink(ctx, db.UseLinkParams{At: &at, ID: id}))
}
