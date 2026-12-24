package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres/db"
)

// MediaRepo implements media.Repo and the media-file reads of the API.
type MediaRepo struct{ c *CMS }

// Media returns the media repository over the same pool.
func (c *CMS) Media() *MediaRepo { return &MediaRepo{c: c} }

func i32(v int) *int32 {
	if v == 0 {
		return nil
	}
	n := int32(min(v, 1<<30)) // #nosec G115 -- clamped
	return &n
}

// ReplaceFiles swaps the file set of a media item in one transaction.
func (m *MediaRepo) ReplaceFiles(ctx context.Context, mediaID string, files []domain.MediaFile) error {
	return pgx.BeginFunc(ctx, m.c.pool, func(tx pgx.Tx) error {
		q := db.New(tx)
		if err := q.DeleteMediaFiles(ctx, mediaID); err != nil {
			return err
		}
		for _, f := range files {
			var peaks []byte
			if len(f.Peaks) > 0 {
				var err error
				if peaks, err = json.Marshal(f.Peaks); err != nil {
					return err
				}
			}
			var dur *float32
			if f.DurationSec > 0 {
				d := float32(f.DurationSec)
				dur = &d
			}
			if err := q.InsertMediaFile(ctx, db.InsertMediaFileParams{
				MediaID: mediaID, Role: f.Role, Variant: f.Variant, Bucket: f.Bucket, ObjectKey: f.Key, Mime: f.Mime,
				Bytes: f.Bytes, Width: i32(f.Width), Height: i32(f.Height), DurationSec: dur, Peaks: peaks,
			}); err != nil {
				return err
			}
		}
		return nil
	})
}

func strp(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// SetJob records the processing state of a media item.
func (m *MediaRepo) SetJob(ctx context.Context, mediaID, status, errMsg, quarantine, originalName string) error {
	return m.c.q.UpsertMediaJob(ctx, db.UpsertMediaJobParams{MediaID: mediaID, Status: status, Error: strp(errMsg),
		Quarantine: strp(quarantine), OriginalName: strp(originalName)})
}

// SetScan records the virus scan's verdict on the original.
func (m *MediaRepo) SetScan(ctx context.Context, mediaID, verdict string) error {
	return m.c.q.SetMediaScan(ctx, db.SetMediaScanParams{MediaID: mediaID, Scan: strp(verdict)})
}

// Waiting returns the quarantine name of a file of the item that is not
// processed yet, "" when there is none.
func (m *MediaRepo) Waiting(ctx context.Context, mediaID string) (string, error) {
	j, err := m.c.q.MediaJob(ctx, mediaID)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && j.Status != "queued" && j.Status != "scanning") {
		return "", nil
	}
	return deref(j.Quarantine), err
}

// Job is the processing state shown in the CMS.
type Job struct {
	Status       string    `json:"status"`
	Error        string    `json:"error,omitempty"`
	OriginalName string    `json:"originalName,omitempty"`
	UpdatedAt    time.Time `json:"updatedAt"`
	Scan         string    `json:"scan,omitempty"`
}

// JobOf returns the job of a media item, or ok=false.
func (m *MediaRepo) JobOf(ctx context.Context, mediaID string) (Job, bool, error) {
	j, err := m.c.q.MediaJob(ctx, mediaID)
	if errors.Is(err, pgx.ErrNoRows) {
		return Job{}, false, nil
	}
	if err != nil {
		return Job{}, false, err
	}
	return Job{Status: j.Status, Error: deref(j.Error), OriginalName: deref(j.OriginalName), UpdatedAt: j.UpdatedAt, Scan: deref(j.Scan)}, true, nil
}

// QueueYouTubePoster queues the mirroring of a video's cover: a job without
// a quarantine file. Nothing is queued when the cover of this video is
// there or a job of the item is still waiting (an upload is never lost).
func (m *MediaRepo) QueueYouTubePoster(ctx context.Context, mediaID, videoID string) (bool, error) {
	files, err := m.Files(ctx, []string{mediaID})
	if err != nil {
		return false, err
	}
	for _, f := range files[mediaID] {
		if media.IsYouTubePoster(f) && f.Variant == videoID {
			return false, nil
		}
	}
	n, err := m.c.q.QueueFilelessJob(ctx, mediaID)
	return n > 0, err
}

// QueueRights queues the items whose files do not fit their rights: one, or
// all of them with an empty id.
func (m *MediaRepo) QueueRights(ctx context.Context, mediaID string, b storage.Names) (int64, error) {
	return m.c.q.QueueRightsJobs(ctx, db.QueueRightsJobsParams{ID: mediaID, Public: b.Public, Protected: b.Protected})
}

// InUse implements media.Repo.
func (m *MediaRepo) InUse(ctx context.Context, bucket string, keys []string, exceptID string) (map[string]bool, error) {
	rows, err := m.c.q.MediaKeysInUse(ctx, db.MediaKeysInUseParams{Bucket: bucket, Keys: keys, ExceptID: exceptID})
	out := map[string]bool{}
	for _, k := range rows {
		out[k] = true
	}
	return out, err
}

// Claim takes the next queued job; ok=false when there is none.
func (m *MediaRepo) Claim(ctx context.Context) (mediaID, quarantine, originalName string, ok bool, err error) {
	r, err := m.c.q.ClaimQueuedJob(ctx)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", "", false, nil
	}
	if err != nil {
		return "", "", "", false, err
	}
	return r.MediaID, deref(r.Quarantine), deref(r.OriginalName), true, nil
}

// ResetStale puts jobs stuck in "processing" back into the queue.
func (m *MediaRepo) ResetStale(ctx context.Context, before time.Time) (int64, error) {
	return m.c.q.ResetStaleJobs(ctx, before)
}

// Files returns the stored files of media items, by item.
func (m *MediaRepo) Files(ctx context.Context, ids []string) (map[string][]domain.MediaFile, error) {
	rows, err := m.c.q.MediaFilesOf(ctx, ids)
	if err != nil {
		return nil, err
	}
	out := map[string][]domain.MediaFile{}
	for _, r := range rows {
		f := domain.MediaFile{MediaID: r.MediaID, Role: r.Role, Variant: r.Variant, Bucket: r.Bucket, Key: r.ObjectKey, Mime: r.Mime, Bytes: r.Bytes}
		if r.Width != nil {
			f.Width = int(*r.Width)
		}
		if r.Height != nil {
			f.Height = int(*r.Height)
		}
		if r.DurationSec != nil {
			f.DurationSec = float64(*r.DurationSec)
		}
		if len(r.Peaks) > 0 {
			_ = json.Unmarshal(r.Peaks, &f.Peaks)
		}
		out[r.MediaID] = append(out[r.MediaID], f)
	}
	return out, nil
}
