package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres/db"
)

var _ cms.History = (*CMS)(nil)

func (c *CMS) AddVersion(ctx context.Context, doc cms.ItemDoc, action, actor string, at time.Time) (int, error) {
	raw, err := cms.EncodeDoc(doc)
	if err != nil {
		return 0, err
	}
	p := db.AddVersionParams{Kind: string(doc.Kind), ID: doc.ID, Action: action, ActorEmail: actor, SavedAt: at, Doc: raw}
	n, err := c.q.AddVersion(ctx, p)
	if err != nil && isUniqueViolation(err) {
		n, err = c.q.AddVersion(ctx, p) // two saves raced for the same number
	}
	return int(n), err
}

// AmendVersion implements cms.History.
func (c *CMS) AmendVersion(ctx context.Context, doc cms.ItemDoc, action, actor string, since time.Time) (bool, error) {
	raw, err := cms.EncodeDoc(doc)
	if err != nil {
		return false, err
	}
	n, err := c.q.AmendVersion(ctx, db.AmendVersionParams{Kind: string(doc.Kind), ID: doc.ID, Action: action, ActorEmail: actor, Since: since, Doc: raw})
	return n > 0, err
}

func (c *CMS) Versions(ctx context.Context, kind domain.Kind, id string) ([]cms.Version, error) {
	rows, err := c.q.ListVersions(ctx, db.ListVersionsParams{Kind: string(kind), ID: id})
	if err != nil {
		return nil, err
	}
	out := make([]cms.Version, 0, len(rows))
	for _, r := range rows {
		out = append(out, cms.Version{N: int(r.N), Action: r.Action, ActorEmail: r.ActorEmail, SavedAt: r.SavedAt})
	}
	return out, nil
}

func (c *CMS) Version(ctx context.Context, kind domain.Kind, id string, n int) (cms.Version, error) {
	if n < 1 || n > 1<<30 {
		return cms.Version{}, cms.ErrNotFound
	}
	r, err := c.q.GetVersion(ctx, db.GetVersionParams{Kind: string(kind), ID: id, N: int32(n)}) // #nosec G115 -- range checked above
	if err != nil {
		return cms.Version{}, notFound(err)
	}
	d, err := cms.DocFromJSON(r.Doc)
	if err != nil {
		return cms.Version{}, err
	}
	return cms.Version{N: int(r.N), Action: r.Action, ActorEmail: r.ActorEmail, SavedAt: r.SavedAt, Doc: d}, nil
}

func (c *CMS) DeleteVersions(ctx context.Context, kind domain.Kind, id string) error {
	return c.q.DeleteVersions(ctx, db.DeleteVersionsParams{Kind: string(kind), ID: id})
}

func (c *CMS) PutTrash(ctx context.Context, e cms.TrashEntry) error {
	raw, err := cms.EncodeDoc(*e.Doc)
	if err != nil {
		return err
	}
	return c.q.PutTrash(ctx, db.PutTrashParams{Kind: string(e.Kind), ID: e.ID, Title: e.Title, ActorEmail: e.ActorEmail,
		DeletedAt: e.DeletedAt, Doc: raw})
}

// CountTrash implements cms.History.
func (c *CMS) CountTrash(ctx context.Context) (int, error) {
	n, err := c.q.CountTrash(ctx)
	return int(n), err
}

// OldTrash implements cms.History.
func (c *CMS) OldTrash(ctx context.Context, before time.Time) ([]cms.TrashEntry, error) {
	rows, err := c.q.OldTrash(ctx, before)
	if err != nil {
		return nil, err
	}
	out := make([]cms.TrashEntry, len(rows))
	for i, r := range rows {
		out[i] = cms.TrashEntry{Kind: domain.Kind(r.Kind), ID: r.ID, Title: r.Title, ActorEmail: r.ActorEmail, DeletedAt: r.DeletedAt}
	}
	return out, nil
}

func (c *CMS) TrashList(ctx context.Context, pg cms.Paging) ([]cms.TrashEntry, error) {
	rows, err := c.q.ListTrash(ctx, db.ListTrashParams{Lim: int32(pg.Size), Off: int32(pg.Offset())}) // #nosec G115 -- bounded by cms.PagingOf
	if err != nil {
		return nil, err
	}
	out := make([]cms.TrashEntry, 0, len(rows))
	for _, r := range rows {
		out = append(out, cms.TrashEntry{Kind: domain.Kind(r.Kind), ID: r.ID, Title: r.Title, ActorEmail: r.ActorEmail, DeletedAt: r.DeletedAt})
	}
	return out, nil
}

func (c *CMS) TrashGet(ctx context.Context, kind domain.Kind, id string) (cms.TrashEntry, error) {
	r, err := c.q.GetTrash(ctx, db.GetTrashParams{Kind: string(kind), ID: id})
	if err != nil {
		return cms.TrashEntry{}, notFound(err)
	}
	d, err := cms.DocFromJSON(r.Doc)
	if err != nil {
		return cms.TrashEntry{}, err
	}
	return cms.TrashEntry{Kind: domain.Kind(r.Kind), ID: r.ID, Title: r.Title, ActorEmail: r.ActorEmail, DeletedAt: r.DeletedAt, Doc: d}, nil
}

func (c *CMS) TrashRemove(ctx context.Context, kind domain.Kind, id string) error {
	n, err := c.q.RemoveTrash(ctx, db.RemoveTrashParams{Kind: string(kind), ID: id})
	if err != nil {
		return err
	}
	if n == 0 {
		return cms.ErrNotFound
	}
	return nil
}

func isUniqueViolation(err error) bool { return errors.Is(conflict(err), cms.ErrConflict) }
