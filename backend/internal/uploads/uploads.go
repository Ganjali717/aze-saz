// Package uploads takes large media files in parts (C5, EM 23.12): the
// browser sends 50 MB parts straight to the quarantine bucket through
// presigned URLs, past the 100 MB request limit of Cloudflare. A finished
// file is only registered here; the media worker fetches it, scans it and
// decides what is stored where. The quarantine bucket is never public.
package uploads

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/media"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
)

const (
	PartSize = 50 << 20
	MaxSize  = 2 << 30 // SECURITY.md §5, as for direct uploads
	// URLTime is how long one part may take to start: a slow line sends
	// 50 MB in minutes, the browser asks for new URLs as it goes.
	URLTime = time.Hour
	// KeepFor is how long an unfinished upload can be continued. The bucket
	// drops its parts after a day too (lifecycle rule, Infra).
	KeepFor = 24 * time.Hour
	// MaxOpen is the most unfinished uploads of one editor.
	MaxOpen = 20
)

var (
	ErrNotFound   = errors.New("uploads: no such upload")
	ErrTooLarge   = errors.New("uploads: the file is larger than 2 GB")
	ErrTooMany    = errors.New("uploads: too many unfinished uploads")
	ErrIncomplete = errors.New("uploads: parts are missing")
)

// Upload is one unfinished upload.
type Upload struct {
	ID        string
	UserID    string
	MediaID   string // "": a draft is made when the file is complete
	Name      string
	Size      int64
	Modified  int64
	Key       string
	S3ID      string
	CreatedAt time.Time
}

// Repo stores the unfinished uploads. Get finds only the user's own.
type Repo interface {
	Insert(ctx context.Context, u Upload) (id string, err error) // ErrNotFound: no such media item
	Get(ctx context.Context, id, userID string) (Upload, error)
	List(ctx context.Context, userID string) ([]Upload, error)
	Stale(ctx context.Context, before time.Time) ([]Upload, error)
	SetMedia(ctx context.Context, id, mediaID string) error
	Delete(ctx context.Context, id string) error
}

// Service runs the uploads over the quarantine bucket.
type Service struct {
	Store  storage.Multipart
	Bucket string
	Repo   Repo
	Now    func() time.Time
}

// Parts is the number of parts of a file: all have PartSize but the last.
func Parts(size int64) int { return int((size + PartSize - 1) / PartSize) }

// PartLen is the size of part n (from 1); 0 = there is no such part.
func PartLen(size int64, n int) int64 {
	if n < 1 || n > Parts(size) {
		return 0
	}
	return min(PartSize, size-int64(n-1)*PartSize)
}

// Start opens an upload.
func (s *Service) Start(ctx context.Context, u Upload) (Upload, error) {
	if u.Size > MaxSize {
		return Upload{}, ErrTooLarge
	}
	s.sweep(ctx)
	open, err := s.Repo.List(ctx, u.UserID)
	if err != nil {
		return Upload{}, err
	}
	if len(open) >= MaxOpen {
		return Upload{}, ErrTooMany
	}
	// The server names the object; the original name is metadata only.
	rnd := make([]byte, 16)
	if _, err := rand.Read(rnd); err != nil {
		return Upload{}, err
	}
	u.Key, u.CreatedAt = "in/"+hex.EncodeToString(rnd), s.Now()
	if u.S3ID, err = s.Store.CreateMultipart(ctx, s.Bucket, u.Key); err != nil {
		return Upload{}, err
	}
	if u.ID, err = s.Repo.Insert(ctx, u); err != nil {
		_ = s.Store.AbortMultipart(context.WithoutCancel(ctx), s.Bucket, u.Key, u.S3ID)
		return Upload{}, err
	}
	return u, nil
}

// Done lists the parts that arrived whole. A part of another size does not
// count: it is sent again and replaced.
func (s *Service) Done(ctx context.Context, u Upload) ([]int, error) {
	parts, err := s.Store.ListParts(ctx, s.Bucket, u.Key, u.S3ID)
	if err != nil && !errors.Is(err, storage.ErrNotFound) {
		return nil, err
	}
	done := []int{}
	for _, p := range parts {
		if p.Size == PartLen(u.Size, p.N) {
			done = append(done, p.N)
		}
	}
	return done, nil
}

// Sign returns the URL to PUT part n to.
func (s *Service) Sign(ctx context.Context, u Upload, n int) (string, error) {
	if PartLen(u.Size, n) == 0 {
		return "", ErrNotFound
	}
	return s.Store.PresignPart(ctx, s.Bucket, u.Key, u.S3ID, n, URLTime)
}

// Join makes one object of the parts and returns what its first bytes say
// it is. Everything is checked against the store, nothing is taken from the
// browser. It may be repeated after a lost answer.
func (s *Service) Join(ctx context.Context, u Upload) (media.Type, error) {
	parts, err := s.Store.ListParts(ctx, s.Bucket, u.Key, u.S3ID)
	switch {
	case errors.Is(err, storage.ErrNotFound): // joined before, or expired
		info, herr := s.Store.Head(ctx, s.Bucket, u.Key)
		if herr != nil || info.Size != u.Size {
			return "", ErrNotFound
		}
	case err != nil:
		return "", err
	default:
		if len(parts) != Parts(u.Size) {
			return "", ErrIncomplete
		}
		for i, p := range parts {
			if p.N != i+1 || p.Size != PartLen(u.Size, p.N) {
				return "", ErrIncomplete
			}
		}
		if err := s.Store.CompleteMultipart(ctx, s.Bucket, u.Key, u.S3ID, parts); err != nil {
			return "", err
		}
	}
	body, _, err := s.Store.Get(ctx, s.Bucket, u.Key, fmt.Sprintf("bytes=0-%d", media.HeadSize-1))
	if err != nil {
		return "", err
	}
	defer func() { _ = body.Close() }()
	head, err := io.ReadAll(io.LimitReader(body, media.HeadSize))
	if err != nil {
		return "", fmt.Errorf("uploads: read header: %w", err)
	}
	typ, _, err := media.DetectBytes(head)
	return typ, err
}

// Drop cancels an upload and removes everything of it.
func (s *Service) Drop(ctx context.Context, u Upload) error {
	ctx = context.WithoutCancel(ctx)
	if err := s.Store.AbortMultipart(ctx, s.Bucket, u.Key, u.S3ID); err != nil && !errors.Is(err, storage.ErrNotFound) {
		return err
	}
	// Joined already: the object itself.
	if err := s.Store.Delete(ctx, s.Bucket, u.Key); err != nil {
		return err
	}
	return s.Repo.Delete(ctx, u.ID)
}

// sweep drops uploads nobody came back to; the bucket's own rule does the
// same for parts, this also removes the rows.
func (s *Service) sweep(ctx context.Context) {
	old, err := s.Repo.Stale(ctx, s.Now().Add(-KeepFor))
	if err != nil {
		return
	}
	for _, u := range old {
		_ = s.Drop(ctx, u)
	}
}
