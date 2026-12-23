package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
)

// bucketStore records what storage init asks of the object store.
type bucketStore struct {
	storage.Fake
	existing map[string]bool
	created  []string
	checked  []string
	cors     string
	uploads  string
}

func (b *bucketStore) EnsureBuckets(_ context.Context, names []string) error {
	b.created = append(b.created, names...)
	return nil
}

func (b *bucketStore) CheckBuckets(_ context.Context, names []string) error {
	for _, n := range names {
		b.checked = append(b.checked, n)
		if !b.existing[n] {
			return fmt.Errorf("%w: %s: 404", storage.ErrBucket, n)
		}
	}
	return nil
}

func (b *bucketStore) SetCORS(_ context.Context, bucket string, _ []string) error {
	b.cors = bucket
	return nil
}

func (b *bucketStore) SetUploadCORS(_ context.Context, bucket string, _ []string) error {
	b.uploads = bucket
	return nil
}

func bucketConfig(t *testing.T, env string) config.Config {
	t.Helper()
	cfg, err := config.FromLookup(func(k string) (string, bool) {
		v, ok := map[string]string{
			"APP_ENV": env, "DATABASE_URL": "postgres://***@db/x",
			"S3_BUCKET_PUBLIC": "goyce-public-" + env, "S3_BUCKET_PROTECTED": "goyce-protected-" + env, "S3_BUCKET_MASTERS": "goyce-masters-" + env,
			"S3_QUARANTINE_BUCKET": "goyce-quarantine-" + env,
		}[k]
		return v, ok
	})
	if err != nil {
		t.Fatal(err)
	}
	return cfg
}

var quiet = slog.New(slog.NewTextHandler(io.Discard, nil))

func TestStorageInitCreatesBucketsOnlyInDevelopment(t *testing.T) {
	st := &bucketStore{}
	cfg := bucketConfig(t, "development")
	if err := prepareStorage(context.Background(), st, cfg, quiet, 1, 0); err != nil {
		t.Fatal(err)
	}
	if strings.Join(st.created, ",") != "goyce-public-development,goyce-protected-development,goyce-masters-development,goyce-quarantine-development" || st.uploads != "goyce-quarantine-development" || st.cors != "goyce-public-development" {
		t.Fatalf("development: created %v, cors %q", st.created, st.cors)
	}
	for _, env := range []string{"staging", "production"} {
		cfg := bucketConfig(t, env)
		all := map[string]bool{cfg.S3BucketPublic: true, cfg.S3BucketProtected: true, cfg.S3BucketMasters: true, cfg.S3QuarantineBucket: true}
		st := &bucketStore{existing: all}
		if err := prepareStorage(context.Background(), st, cfg, quiet, 1, 0); err != nil {
			t.Fatalf("%s: %v", env, err)
		}
		if len(st.created) != 0 || st.cors != "" || st.uploads != "" || len(st.checked) != 4 {
			t.Fatalf("%s: must only check the buckets: created %v, cors %q, checked %v", env, st.created, st.cors, st.checked)
		}
		// A missing bucket stops the start, nothing is created.
		delete(all, cfg.S3BucketMasters)
		st = &bucketStore{existing: all}
		err := prepareStorage(context.Background(), st, cfg, quiet, 1, 0)
		if !errors.Is(err, storage.ErrBucket) || !strings.Contains(err.Error(), cfg.S3BucketMasters) || len(st.created) != 0 {
			t.Fatalf("%s: missing bucket: err %v, created %v", env, err, st.created)
		}
	}
}

// TestNoBucketNameInCode: bucket names come from configuration only; the
// defaults live in internal/config.
func TestNoBucketNameInCode(t *testing.T) {
	name := regexp.MustCompile(`goyce-(public|protected|masters|quarantine)`)
	root := filepath.Join("..", "..")
	var hits []string
	err := filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(p, ".go") || strings.HasSuffix(p, "_test.go") {
			return err
		}
		if filepath.ToSlash(p) == "../../internal/config/config.go" {
			return nil
		}
		b, err := os.ReadFile(p) // #nosec G304 -- repository files
		if err != nil {
			return err
		}
		if name.Match(b) {
			hits = append(hits, p)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(hits) > 0 {
		t.Fatalf("bucket names written in code (use S3_BUCKET_*): %v", hits)
	}
}

func TestBucketConfigValidated(t *testing.T) {
	for _, env := range []map[string]string{
		{"S3_BUCKET_PUBLIC": "Goyce_Public"},
		{"S3_BUCKET_MASTERS": "goyce-public"},     // masters shared with the public bucket
		{"S3_QUARANTINE_BUCKET": "goyce-masters"}, // browsers would write into the masters
	} {
		_, err := config.FromLookup(func(k string) (string, bool) { v, ok := env[k]; return v, ok })
		if err == nil {
			t.Fatalf("%v: accepted", env)
		}
	}
}

// Staging and production start without the quarantine bucket: large uploads
// are off until Infra has made it. The browser may reach the store only then.
func TestQuarantineBucketIsOptional(t *testing.T) {
	get := func(env map[string]string) config.Config {
		cfg, err := config.FromLookup(func(k string) (string, bool) { v, ok := env[k]; return v, ok })
		if err != nil {
			t.Fatal(err)
		}
		return cfg
	}
	env := map[string]string{"APP_ENV": "staging", "S3_ENDPOINT": "https://acc.r2.example.com"}
	cfg := get(env)
	st := &bucketStore{existing: map[string]bool{cfg.S3BucketPublic: true, cfg.S3BucketProtected: true, cfg.S3BucketMasters: true}}
	if err := prepareStorage(context.Background(), st, cfg, quiet, 1, 0); err != nil || uploadOrigin(cfg) != "" {
		t.Fatalf("%v, origin %q", err, uploadOrigin(cfg))
	}
	env["S3_QUARANTINE_BUCKET"] = "goyce-quarantine-staging"
	cfg = get(env)
	if err := prepareStorage(context.Background(), st, cfg, quiet, 1, 0); !errors.Is(err, storage.ErrBucket) || uploadOrigin(cfg) != "https://acc.r2.example.com" {
		t.Fatalf("a named bucket that is not there: %v, origin %q", err, uploadOrigin(cfg))
	}
}
