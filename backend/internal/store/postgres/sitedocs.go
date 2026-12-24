package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres/db"
)

var _ cms.SiteDocStore = (*CMS)(nil)

// SiteDocs implements cms.SiteDocStore.
func (c *CMS) SiteDocs(ctx context.Context) ([]cms.SiteDoc, error) {
	rows, err := c.q.SiteDocs(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]cms.SiteDoc, len(rows))
	for i, r := range rows {
		out[i] = cms.SiteDoc{Key: r.Key, HasDraft: r.HasDraft, Live: r.Live, Published: toInt(r.Published), ActorEmail: r.ActorEmail, UpdatedAt: r.UpdatedAt.UTC()}
	}
	return out, nil
}

// SiteDoc implements cms.SiteDocStore.
func (c *CMS) SiteDoc(ctx context.Context, key string) (cms.SiteDoc, error) {
	r, err := c.q.SiteDoc(ctx, key)
	if err != nil {
		return cms.SiteDoc{}, notFound(err)
	}
	return cms.SiteDoc{Key: r.Key, Draft: r.Draft, HasDraft: r.Draft != nil, Live: r.Live, Rev: r.Rev, Published: toInt(r.Published),
		ActorEmail: r.ActorEmail, UpdatedAt: r.UpdatedAt.UTC()}, nil
}

// SiteVersions implements cms.SiteDocStore.
func (c *CMS) SiteVersions(ctx context.Context, key string) ([]cms.SiteVersion, error) {
	rows, err := c.q.SiteVersions(ctx, key)
	out := make([]cms.SiteVersion, len(rows))
	for i, r := range rows {
		out[i] = cms.SiteVersion{N: int(r.N), Note: r.Note, ActorEmail: r.ActorEmail, PublishedAt: r.PublishedAt.UTC()}
	}
	return out, err
}

// SiteVersion implements cms.SiteDocStore.
func (c *CMS) SiteVersion(ctx context.Context, key string, n int) (json.RawMessage, error) {
	if n < 1 || n > 1<<30 {
		return nil, cms.ErrNotFound
	}
	v, err := c.q.SiteVersion(ctx, db.SiteVersionParams{Key: key, N: int32(n)}) // #nosec G115 -- range checked above
	return v, notFound(err)
}

// PutSiteDraft implements cms.SiteDocStore.
func (c *CMS) PutSiteDraft(ctx context.Context, key string, draft json.RawMessage, base int64, actor string, at time.Time) (int64, error) {
	rev, err := c.q.PutSiteDraft(ctx, db.PutSiteDraftParams{Key: key, Draft: draft, Base: base, ActorEmail: actor, UpdatedAt: at})
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, cms.ErrStale
	}
	return rev, err
}

// PublishSite implements cms.SiteDocStore.
func (c *CMS) PublishSite(ctx context.Context, key string, value json.RawMessage, base int64, note, actor string, at time.Time) (int, error) {
	n := 0
	err := pgx.BeginFunc(ctx, c.pool, func(tx pgx.Tx) error {
		q := db.New(tx)
		rev, err := q.LockSiteDoc(ctx, key)
		if err != nil {
			return notFound(err)
		}
		if rev != base {
			return cms.ErrStale
		}
		p := db.PublishSiteDocParams{Key: key, ActorEmail: actor, UpdatedAt: at}
		if value != nil {
			v, err := q.AddSiteVersion(ctx, db.AddSiteVersionParams{Key: key, Value: value, Note: note, ActorEmail: actor, PublishedAt: at})
			if err != nil {
				return err
			}
			n, p.Published = int(v), &v
		}
		return q.PublishSiteDoc(ctx, p)
	})
	return n, err
}

// DropSiteDraft implements cms.SiteDocStore.
func (c *CMS) DropSiteDraft(ctx context.Context, key, actor string, at time.Time) error {
	return c.q.DropSiteDraft(ctx, db.DropSiteDraftParams{Key: key, ActorEmail: actor, UpdatedAt: at})
}

// DeleteSiteDoc implements cms.SiteDocStore.
func (c *CMS) DeleteSiteDoc(ctx context.Context, key string) error {
	n, err := c.q.DeleteSiteDoc(ctx, key)
	if err == nil && n == 0 {
		return cms.ErrNotFound
	}
	return err
}
