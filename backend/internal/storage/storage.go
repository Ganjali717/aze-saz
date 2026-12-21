// Package storage is the object store of the media pipeline (M3.5): an S3
// API with a configurable endpoint and path-style addressing, so the same
// code talks to SeaweedFS in development and Cloudflare R2 in production —
// there are no storage-specific branches. Tests use the in-memory Fake.
package storage

import (
	"context"
	"errors"
	"io"
	"time"
)

// Buckets by rights (SECURITY.md §4): open web versions, portal_only web
// versions, and masters (originals and restricted material, never public).
const (
	BucketPublic    = "goyce-public"
	BucketProtected = "goyce-protected"
	BucketMasters   = "goyce-masters"
)

// Buckets lists every bucket the portal uses.
var Buckets = []string{BucketPublic, BucketProtected, BucketMasters}

// ErrNotFound is returned for a missing object.
var ErrNotFound = errors.New("storage: object not found")

// Info describes a stored object.
type Info struct {
	Size         int64
	ContentType  string
	ETag         string
	ContentRange string // set for a ranged read
}

// Store is an S3-compatible object store.
type Store interface {
	Put(ctx context.Context, bucket, key string, body io.ReadSeeker, size int64, contentType string) error
	// Get reads an object; rng is an HTTP Range header value or "".
	Get(ctx context.Context, bucket, key, rng string) (io.ReadCloser, Info, error)
	Head(ctx context.Context, bucket, key string) (Info, error)
	Delete(ctx context.Context, bucket, key string) error
	// PresignGet returns a time-limited GET URL (restricted material).
	PresignGet(ctx context.Context, bucket, key string, ttl time.Duration) (string, error)
	// EnsureBuckets creates missing buckets (development and CI only).
	EnsureBuckets(ctx context.Context, names []string) error
	// SetCORS allows GET/HEAD from the given origins on a bucket.
	SetCORS(ctx context.Context, bucket string, origins []string) error
}
