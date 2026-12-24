package postgres

import (
	"context"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres/db"
)

var _ cms.SEOStore = (*CMS)(nil)

func (c *CMS) SEO(ctx context.Context, kind domain.Kind, id string) (cms.SEO, error) {
	r, err := c.q.GetSEO(ctx, db.GetSEOParams{Kind: string(kind), ID: id})
	if err != nil {
		if notFound(err) == cms.ErrNotFound {
			return cms.SEO{}, nil
		}
		return cms.SEO{}, err
	}
	return cms.SEO{Title: r.Title, Description: r.Description, OGImage: r.OgImage, NoIndex: r.Noindex}, nil
}

func (c *CMS) PutSEO(ctx context.Context, kind domain.Kind, id string, s cms.SEO) error {
	if s.Title == nil && s.Description == nil && s.OGImage == nil && !s.NoIndex {
		return c.q.DeleteSEO(ctx, db.DeleteSEOParams{Kind: string(kind), ID: id})
	}
	return conflict(c.q.PutSEO(ctx, db.PutSEOParams{Kind: string(kind), ID: id, Title: s.Title,
		Description: s.Description, OgImage: s.OGImage, Noindex: s.NoIndex}))
}

func (c *CMS) AllSEO(ctx context.Context) ([]cms.SEOEntry, error) {
	rows, err := c.q.ListSEO(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]cms.SEOEntry, 0, len(rows))
	for _, r := range rows {
		out = append(out, cms.SEOEntry{Kind: domain.Kind(r.Kind), ID: r.ID, Slug: r.Slug,
			SEO: cms.SEO{Title: r.Title, Description: r.Description, OGImage: r.OgImage, NoIndex: r.Noindex}})
	}
	return out, nil
}

func (c *CMS) Redirects(ctx context.Context) ([]cms.Redirect, error) {
	rows, err := c.q.ListRedirects(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]cms.Redirect, 0, len(rows))
	for _, r := range rows {
		out = append(out, cms.Redirect{ID: r.ID, From: r.FromPath, To: r.ToPath, Note: r.Note, ActorEmail: r.ActorEmail, CreatedAt: r.CreatedAt})
	}
	return out, nil
}

// RedirectPage implements cms.SEOStore.
func (c *CMS) RedirectPage(ctx context.Context, pg cms.Paging) ([]cms.Redirect, error) {
	rows, err := c.q.RedirectPage(ctx, db.RedirectPageParams{Lim: int32(pg.Size), Off: int32(pg.Offset())}) // #nosec G115 -- bounded by cms.PagingOf
	if err != nil {
		return nil, err
	}
	out := make([]cms.Redirect, len(rows))
	for i, r := range rows {
		out[i] = cms.Redirect{ID: r.ID, From: r.FromPath, To: r.ToPath, Note: r.Note, ActorEmail: r.ActorEmail, CreatedAt: r.CreatedAt}
	}
	return out, nil
}

// CountRedirects implements cms.SEOStore.
func (c *CMS) CountRedirects(ctx context.Context) (int, error) {
	n, err := c.q.CountRedirects(ctx)
	return int(n), err
}

func (c *CMS) AddRedirect(ctx context.Context, r cms.Redirect) (int64, error) {
	id, err := c.q.AddRedirect(ctx, db.AddRedirectParams{FromPath: r.From, ToPath: r.To, Note: r.Note,
		ActorEmail: r.ActorEmail, CreatedAt: r.CreatedAt})
	return id, conflict(err)
}

func (c *CMS) DeleteRedirect(ctx context.Context, id int64) error {
	n, err := c.q.DeleteRedirect(ctx, id)
	if err != nil {
		return err
	}
	if n == 0 {
		return cms.ErrNotFound
	}
	return nil
}
