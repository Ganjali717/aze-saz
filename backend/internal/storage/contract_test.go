package storage_test

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
)

// Contract of the object store the pipeline relies on (EM, M3.5): put, get,
// head, delete, Range, presigned GET for 5 minutes and its refusal after
// expiry, anonymous read only of goyce-public, CORS. Runs against a real
// S3 service (CI: SeaweedFS) when S3_TEST_ENDPOINT is set; the same test
// runs on the in-memory fake.
func TestContractFake(t *testing.T) { contract(t, storage.NewFake(), "") }

func TestContractS3(t *testing.T) {
	ep := os.Getenv("S3_TEST_ENDPOINT")
	if ep == "" {
		t.Skip("S3_TEST_ENDPOINT is not set")
	}
	s, err := storage.NewS3(storage.Config{Endpoint: ep, Region: "auto", AccessKey: os.Getenv("S3_TEST_ACCESS_KEY_ID"), SecretKey: os.Getenv("S3_TEST_SECRET_ACCESS_KEY")})
	if err != nil {
		t.Fatal(err)
	}
	contract(t, s, ep)
}

func contract(t *testing.T, s storage.Store, endpoint string) {
	ctx := context.Background()
	if err := s.EnsureBuckets(ctx, testBuckets.All()); err != nil {
		t.Fatal(err)
	}
	if err := s.EnsureBuckets(ctx, testBuckets.All()); err != nil {
		t.Fatalf("second EnsureBuckets: %v", err)
	}
	body := []byte("0123456789abcdefghij")
	key := "test/" + time.Now().Format("150405.000000") + "/obj.bin"
	for _, b := range testBuckets.All() {
		if err := s.Put(ctx, b, key, bytes.NewReader(body), int64(len(body)), "application/octet-stream"); err != nil {
			t.Fatal(err)
		}
	}
	info, err := s.Head(ctx, testBuckets.Protected, key)
	if err != nil || info.Size != int64(len(body)) {
		t.Fatalf("head: %v %+v", err, info)
	}
	rc, _, err := s.Get(ctx, testBuckets.Protected, key, "")
	if err != nil {
		t.Fatal(err)
	}
	got, _ := io.ReadAll(rc)
	_ = rc.Close()
	if !bytes.Equal(got, body) {
		t.Fatalf("get: %q", got)
	}
	rc, info, err = s.Get(ctx, testBuckets.Protected, key, "bytes=5-9")
	if err != nil {
		t.Fatal(err)
	}
	got, _ = io.ReadAll(rc)
	_ = rc.Close()
	if string(got) != "56789" || !strings.HasPrefix(info.ContentRange, "bytes 5-9/20") {
		t.Fatalf("range: %q %q", got, info.ContentRange)
	}
	if _, err := s.Head(ctx, testBuckets.Protected, key+".missing"); err != storage.ErrNotFound {
		t.Fatalf("missing head: %v", err)
	}
	if err := s.SetCORS(ctx, testBuckets.Public, []string{"http://localhost:5173"}); err != nil {
		t.Fatalf("cors: %v", err)
	}
	if endpoint != "" {
		httpChecks(t, s, endpoint, key, body)
	}
	for _, b := range testBuckets.All() {
		if err := s.Delete(ctx, b, key); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.Head(ctx, testBuckets.Protected, key); err != storage.ErrNotFound {
		t.Fatalf("after delete: %v", err)
	}
}

func httpChecks(t *testing.T, s storage.Store, endpoint, key string, body []byte) {
	ctx := context.Background()
	get := func(url string, hdr ...string) *http.Response {
		req, _ := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
		for i := 0; i+1 < len(hdr); i += 2 {
			req.Header.Set(hdr[i], hdr[i+1])
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = io.Copy(io.Discard, resp.Body)
		_ = resp.Body.Close()
		return resp
	}
	// Anonymous: only goyce-public.
	if r := get(endpoint + "/" + testBuckets.Public + "/" + key); r.StatusCode != http.StatusOK {
		t.Errorf("anonymous read of goyce-public: %d", r.StatusCode)
	}
	for _, b := range []string{testBuckets.Protected, testBuckets.Masters} {
		if r := get(endpoint + "/" + b + "/" + key); r.StatusCode == http.StatusOK {
			t.Errorf("anonymous read of %s allowed", b)
		}
	}
	// CORS on goyce-public for the dev site.
	r := get(endpoint+"/"+testBuckets.Public+"/"+key, "Origin", "http://localhost:5173")
	if r.Header.Get("Access-Control-Allow-Origin") == "" {
		t.Errorf("no CORS header for an allowed origin")
	}
	// Presigned GET: works now, refused after expiry.
	url, err := s.PresignGet(ctx, testBuckets.Masters, key, 5*time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(url, "X-Amz-Expires=300") {
		t.Errorf("presign is not 5 minutes")
	}
	if r := get(url); r.StatusCode != http.StatusOK {
		t.Errorf("presigned GET: %d", r.StatusCode)
	}
	short, err := s.PresignGet(ctx, testBuckets.Masters, key, time.Second)
	if err != nil {
		t.Fatal(err)
	}
	time.Sleep(2500 * time.Millisecond)
	if r := get(short); r.StatusCode == http.StatusOK {
		t.Errorf("expired presigned GET still works")
	}
	_ = body
}

// testBuckets come from configuration (S3_BUCKET_*, defaults in
// internal/config): the dev SeaweedFS grants anonymous reads by bucket name.
var testBuckets = func() storage.Names {
	cfg, err := config.FromLookup(os.LookupEnv)
	if err != nil {
		panic(err)
	}
	return storage.Names{Public: cfg.S3BucketPublic, Protected: cfg.S3BucketProtected, Masters: cfg.S3BucketMasters}
}()
