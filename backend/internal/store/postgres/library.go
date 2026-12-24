package postgres

import (
	"context"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres/db"
)

var _ cms.Library = (*CMS)(nil)

// LibraryItems implements cms.Library.
func (c *CMS) LibraryItems(ctx context.Context, q cms.LibraryQuery) ([]cms.LibraryItem, error) {
	p := db.LibraryItemsParams{Kind: string(q.Kind), Patterns: likeWords(q.Text), Lim: int32(q.Limit), Off: int32(q.Offset)} // #nosec G115 -- bounded by the service
	if q.Folder != "" {
		p.Folder = &q.Folder
	}
	rows, err := c.q.LibraryItems(ctx, p)
	if err != nil {
		return nil, err
	}
	out := make([]cms.LibraryItem, len(rows))
	for i, r := range rows {
		out[i] = cms.LibraryItem{ID: r.ID, Title: r.Title, Kind: domain.MediaKind(r.Kind), DurationSec: toInt(r.DurationSec), YouTube: r.Youtube,
			Workflow: domain.Workflow(r.Workflow), Rights: domain.Rights(r.Rights), UpdatedAt: r.UpdatedAt, FolderID: r.FolderID,
			Status: r.Status, Error: r.Error, Scan: r.Scan}
	}
	return out, nil
}

// CountLibrary implements cms.Library.
func (c *CMS) CountLibrary(ctx context.Context, q cms.LibraryQuery) (int, error) {
	p := db.CountLibraryParams{Kind: string(q.Kind), Patterns: likeWords(q.Text)}
	if q.Folder != "" {
		p.Folder = &q.Folder
	}
	n, err := c.q.CountLibrary(ctx, p)
	return int(n), err
}

// LibraryKinds implements cms.Library.
func (c *CMS) LibraryKinds(ctx context.Context) (map[domain.MediaKind]int, error) {
	rows, err := c.q.LibraryKinds(ctx)
	out := map[domain.MediaKind]int{}
	for _, r := range rows {
		out[domain.MediaKind(r.Kind)] = int(r.N)
	}
	return out, err
}

// Folders implements cms.Library.
func (c *CMS) Folders(ctx context.Context) ([]cms.Folder, error) {
	rows, err := c.q.Folders(ctx)
	out := make([]cms.Folder, len(rows))
	for i, r := range rows {
		out[i] = cms.Folder{ID: r.ID, Name: r.Name, Count: int(r.N)}
	}
	return out, err
}

// AddFolder implements cms.Library.
func (c *CMS) AddFolder(ctx context.Context, name string) (string, error) {
	id, err := c.q.AddFolder(ctx, name)
	return id, conflict(err)
}

// RenameFolder implements cms.Library.
func (c *CMS) RenameFolder(ctx context.Context, id, name string) error {
	n, err := c.q.RenameFolder(ctx, db.RenameFolderParams{ID: id, Name: name})
	if err == nil && n == 0 {
		return cms.ErrNotFound
	}
	return conflict(err)
}

// DeleteFolder implements cms.Library.
func (c *CMS) DeleteFolder(ctx context.Context, id string) error {
	n, err := c.q.DeleteFolder(ctx, id)
	if err == nil && n == 0 {
		return cms.ErrNotFound
	}
	return err
}

// MoveToFolder implements cms.Library.
func (c *CMS) MoveToFolder(ctx context.Context, ids []string, folder *string) error {
	if folder == nil {
		return c.q.TakeFromFolder(ctx, ids)
	}
	return c.q.PutInFolder(ctx, db.PutInFolderParams{FolderID: *folder, Ids: ids})
}

// MediaUsage implements cms.Library.
func (c *CMS) MediaUsage(ctx context.Context, id string) ([]cms.Usage, error) {
	rows, err := c.q.MediaUsage(ctx, id)
	out := make([]cms.Usage, len(rows))
	for i, r := range rows {
		out[i] = cms.Usage{Kind: domain.Kind(r.Kind), ID: r.ID, How: r.How}
	}
	return out, err
}
