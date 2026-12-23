package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres/db"
	"github.com/Ganjali717/aze-saz/backend/internal/uploads"
)

// UploadRepo implements uploads.Repo.
type UploadRepo struct{ q *db.Queries }

var _ uploads.Repo = (*UploadRepo)(nil)

// Uploads returns the repository of unfinished uploads.
func (c *CMS) Uploads() *UploadRepo { return &UploadRepo{q: c.q} }

func uploadFrom(r db.MediaUpload) uploads.Upload {
	return uploads.Upload{ID: r.ID, UserID: r.UserID, MediaID: deref(r.MediaID), Name: r.Name, Size: r.Size, Modified: r.ModifiedAt,
		Key: r.ObjectKey, S3ID: r.UploadID, CreatedAt: r.CreatedAt}
}

// noUpload: no row, an id that is not a uuid, or a media item that is not
// there are all «not found».
func noUpload(err error) error {
	var pg *pgconn.PgError
	if errors.Is(err, pgx.ErrNoRows) || (errors.As(err, &pg) && (pg.Code == "22P02" || pg.Code == "23503")) {
		return uploads.ErrNotFound
	}
	return err
}

func (r *UploadRepo) Insert(ctx context.Context, u uploads.Upload) (string, error) {
	id, err := r.q.InsertUpload(ctx, db.InsertUploadParams{UserID: u.UserID, MediaID: strPtr(u.MediaID), Name: u.Name, Size: u.Size,
		ModifiedAt: u.Modified, ObjectKey: u.Key, UploadID: u.S3ID, CreatedAt: u.CreatedAt})
	return id, noUpload(err)
}

func (r *UploadRepo) Get(ctx context.Context, id, userID string) (uploads.Upload, error) {
	u, err := r.q.GetUpload(ctx, db.GetUploadParams{ID: id, UserID: userID})
	return uploadFrom(u), noUpload(err)
}

func uploadList(rows []db.MediaUpload, err error) ([]uploads.Upload, error) {
	out := make([]uploads.Upload, len(rows))
	for i, x := range rows {
		out[i] = uploadFrom(x)
	}
	return out, err
}

func (r *UploadRepo) List(ctx context.Context, userID string) ([]uploads.Upload, error) {
	return uploadList(r.q.ListUploads(ctx, userID))
}

func (r *UploadRepo) Stale(ctx context.Context, before time.Time) ([]uploads.Upload, error) {
	return uploadList(r.q.StaleUploads(ctx, before))
}

func (r *UploadRepo) SetMedia(ctx context.Context, id, mediaID string) error {
	return noUpload(r.q.SetUploadMedia(ctx, db.SetUploadMediaParams{ID: id, MediaID: &mediaID}))
}

func (r *UploadRepo) Delete(ctx context.Context, id string) error { return r.q.DeleteUpload(ctx, id) }
