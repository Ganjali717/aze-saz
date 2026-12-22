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

func bucketConfig(t *testing.T, env string) config.Config {
	t.Helper()
	cfg, err := config.FromLookup(func(k string) (string, bool) {
		v, ok := map[string]string{
			"APP_ENV": env, "DATABASE_URL": "postgres://***@db/x",
			"S3_BUCKET_PUBLIC": "goyce-public-" + env, "S3_BUCKET_PROTECTED": "goyce-protected-" + env, "S3_BUCKET_MASTERS": "goyce-masters-" + env,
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
	if strings.Join(st.created, ",") != "goyce-public-development,goyce-protected-development,goyce-masters-development" || st.cors != "goyce-public-development" {
		t.Fatalf("development: created %v, cors %q", st.created, st.cors)
	}
	for _, env := range []string{"staging", "production"} {
		cfg := bucketConfig(t, env)
		all := map[string]bool{cfg.S3BucketPublic: true, cfg.S3BucketProtected: true, cfg.S3BucketMasters: true}
		st := &bucketStore{existing: all}
		if err := prepareStorage(context.Background(), st, cfg, quiet, 1, 0); err != nil {
			t.Fatalf("%s: %v", env, err)
		}
		if len(st.created) != 0 || st.cors != "" || len(st.checked) != 3 {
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
	name := regexp.MustCompile(`goyce-(public|protected|masters)`)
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
		{"S3_BUCKET_MASTERS": "goyce-public"}, // masters shared with the public bucket
	} {
		_, err := config.FromLookup(func(k string) (string, bool) { v, ok := env[k]; return v, ok })
		if err == nil {
			t.Fatalf("%v: accepted", env)
		}
	}
}
