package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/seed"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/memory"
)

func discardLogger() *slog.Logger { return slog.New(slog.NewTextHandler(io.Discard, nil)) }

func newTestAPI(t *testing.T, mutate func(*Options)) http.Handler {
	t.Helper()
	d, err := seed.Load()
	if err != nil {
		t.Fatal(err)
	}
	return newTestAPIWith(t, d, mutate)
}

func seedLoad() (store.Dataset, error) { return seed.Load() }

func newTestAPIWith(t *testing.T, d store.Dataset, mutate func(*Options)) http.Handler {
	t.Helper()
	opts := Options{
		Logger:  discardLogger(),
		Build:   BuildInfo{Version: "1.2.3", Commit: "abc123"},
		Catalog: service.NewCatalog(memory.New(d)),
		Ready:   func(context.Context) map[string]error { return map[string]error{"store": nil} },
	}
	if mutate != nil {
		mutate(&opts)
	}
	return New(opts)
}

func get(h http.Handler, target string, header ...string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, target, nil)
	for i := 0; i+1 < len(header); i += 2 {
		req.Header.Set(header[i], header[i+1])
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func decode(t *testing.T, rec *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var v map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil {
		t.Fatalf("body is not JSON: %v\n%s", err, rec.Body)
	}
	return v
}

func errorCode(t *testing.T, rec *httptest.ResponseRecorder) string {
	t.Helper()
	e, _ := decode(t, rec)["error"].(map[string]any)
	code, _ := e["code"].(string)
	return code
}

func TestSystemRoutes(t *testing.T) {
	h := newTestAPI(t, nil)

	rec := get(h, "/api/v1/health")
	if rec.Code != 200 || rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("health: %d %q", rec.Code, rec.Header().Get("Cache-Control"))
	}
	if body := decode(t, rec); body["status"] != "ok" || body["version"] != "1.2.3" {
		t.Fatalf("health body: %v", body)
	}

	down := newTestAPI(t, func(o *Options) {
		o.Ready = func(context.Context) map[string]error {
			return map[string]error{"store": nil, "media_dir": errors.New("/secret/path not writable")}
		}
	})
	rec = get(down, "/api/v1/ready")
	if rec.Code != http.StatusServiceUnavailable || strings.Contains(rec.Body.String(), "/secret/path") {
		t.Fatalf("ready must be 503 without details: %d %s", rec.Code, rec.Body)
	}
}

func TestErrors(t *testing.T) {
	h := newTestAPI(t, nil)
	tests := []struct {
		name, target string
		status       int
		code         string
	}{
		{"unknown api path", "/api/v1/nope", 404, "not_found"},
		{"non-api path until M4", "/ashiqs", 404, "not_found"},
		{"unknown slug", "/api/v1/ashiqs/asiq-yox", 404, "not_found"},
		{"unknown query parameter", "/api/v1/ashiqs?workflow=draft", 400, "bad_request"},
		{"repeated parameter", "/api/v1/ashiqs?role=ustad&role=ifaci", 400, "bad_request"},
		{"parameter on a detail route", "/api/v1/ashiqs/numune-asiq-1?x=1", 400, "bad_request"},
		{"limit too big", "/api/v1/havas?limit=101", 400, "bad_request"},
		{"limit not a number", "/api/v1/havas?limit=ten", 400, "bad_request"},
		{"bad cursor", "/api/v1/havas?cursor=%7Bnot", 400, "bad_request"},
		{"too long value", "/api/v1/poems?q=" + strings.Repeat("ə", 201), 400, "bad_request"},
		{"search without q", "/api/v1/search", 400, "bad_request"},
		{"search too short", "/api/v1/search?q=a", 400, "bad_request"},
		{"search all-only type", "/api/v1/search?q=saz&type=media", 400, "bad_request"},
		{"export format", "/api/v1/publications/export?format=bibtex", 400, "bad_request"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rec := get(h, tt.target)
			if rec.Code != tt.status || errorCode(t, rec) != tt.code {
				t.Fatalf("got %d %s, want %d %s", rec.Code, rec.Body, tt.status, tt.code)
			}
			if rec.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("errors must not be cached: %q", rec.Header().Get("Cache-Control"))
			}
		})
	}

	req := httptest.NewRequest(http.MethodPost, "/api/v1/ashiqs", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 405 || rec.Header().Get("Allow") != "GET" || errorCode(t, rec) != "method_not_allowed" {
		t.Fatalf("POST: %d %q %s", rec.Code, rec.Header().Get("Allow"), rec.Body)
	}
}

func TestListEnvelopeAndCursor(t *testing.T) {
	h := newTestAPI(t, nil)
	var slugs []string
	target := "/api/v1/havas?limit=5"
	for pages := 0; pages < 5; pages++ {
		rec := get(h, target)
		if rec.Code != 200 {
			t.Fatalf("%s: %d %s", target, rec.Code, rec.Body)
		}
		body := decode(t, rec)
		if body["total"] != float64(12) {
			t.Fatalf("total = %v", body["total"])
		}
		if _, ok := body["facets"].(map[string]any)["group"]; !ok {
			t.Fatalf("facets missing group: %v", body["facets"])
		}
		for _, it := range body["items"].([]any) {
			slugs = append(slugs, it.(map[string]any)["slug"].(string))
		}
		next, _ := body["nextCursor"].(string)
		if next == "" {
			break
		}
		target = "/api/v1/havas?limit=5&cursor=" + next
	}
	if len(slugs) != 12 {
		t.Fatalf("walked %d havas, want 12: %v", len(slugs), slugs)
	}
	if slugs[0] != "bas-saritel" || slugs[1] != "celili" {
		t.Fatalf("order must follow the Azerbaijani alphabet (B, C, Ç…): %v", slugs[:3])
	}
}

func TestFiltersAndAzerbaijaniQuery(t *testing.T) {
	h := newTestAPI(t, nil)
	for _, target := range []string{
		"/api/v1/poems?q=qosma",
		"/api/v1/poems?q=QOŞMA",
		"/api/v1/poems?genre=qosma",
	} {
		body := decode(t, get(h, target))
		if body["total"] != float64(2) {
			t.Errorf("%s: total %v, want 2", target, body["total"])
		}
	}
	// Seed ashiqs are «Nümunə aşıq N»; the Azerbaijani letter still decodes
	// (no 400) and matches nothing.
	body := decode(t, get(h, "/api/v1/ashiqs?letter=%C6%8F")) // Ə
	if body["total"] != float64(0) {
		t.Errorf("letter Ə: total %v", body["total"])
	}
	body = decode(t, get(h, "/api/v1/ashiqs?letter=N"))
	if body["total"] != float64(9) {
		t.Errorf("letter N: total %v", body["total"])
	}
	body = decode(t, get(h, "/api/v1/ashiqs?place=goyce"))
	if body["total"] != float64(9) {
		t.Errorf("place=goyce must include all villages: total %v", body["total"])
	}
}

func TestDetailRoutes(t *testing.T) {
	h := newTestAPI(t, nil)
	for _, target := range []string{
		"/api/v1/meta", "/api/v1/home", "/api/v1/lineage",
		"/api/v1/ashiqs/numune-asiq-1", "/api/v1/ashiqs/numune-asiq-1/poems", "/api/v1/ashiqs/numune-asiq-1/havas",
		"/api/v1/ashiqs/numune-asiq-1/media", "/api/v1/ashiqs/numune-asiq-1/publications", "/api/v1/ashiqs/numune-asiq-1/sources",
		"/api/v1/havas/goyce-gulu", "/api/v1/havas/goyce-gulu/recordings", "/api/v1/havas/goyce-gulu/notations",
		"/api/v1/havas/goyce-gulu/poems", "/api/v1/havas/goyce-gulu/publications", "/api/v1/havas/goyce-gulu/sources",
		"/api/v1/poems/qosma-numune-metn-1", "/api/v1/publications/asiq-seneti-ve-musiqi-enenesi-numune",
		"/api/v1/media/konsert-arxiv-numunesi-1", "/api/v1/notations", "/api/v1/places", "/api/v1/places/kend-a",
		"/api/v1/archive", "/api/v1/archive/elyazma-numune-1", "/api/v1/lessons", "/api/v1/lessons/mizrab-texnikasi",
		"/api/v1/news", "/api/v1/news/yubiley-tedbirleri-plani", "/api/v1/pages/goyce-medeni-muhit",
		"/api/v1/sources/source-pending", "/api/v1/search?q=goyce", "/api/v1/glossary",
		"/api/v1/instruments", "/api/v1/instruments/saz",
	} {
		rec := get(h, target)
		if rec.Code != 200 {
			t.Errorf("%s: %d %s", target, rec.Code, rec.Body)
		}
	}
}

func TestUnknownValuesAreNull(t *testing.T) {
	body := decode(t, get(newTestAPI(t, nil), "/api/v1/ashiqs/numune-asiq-1"))
	for _, k := range []string{"birthYear", "deathYear", "bio", "portrait"} {
		v, ok := body[k]
		if !ok || v != nil {
			t.Errorf("%s = %v (present %v), want explicit null", k, v, ok)
		}
	}
	if body["isSample"] != true {
		t.Errorf("isSample = %v", body["isSample"])
	}
}

func TestETagAndCaching(t *testing.T) {
	h := newTestAPI(t, nil)
	rec := get(h, "/api/v1/havas/goyce-gulu")
	etag := rec.Header().Get("ETag")
	if etag == "" || rec.Header().Get("Cache-Control") != publicCacheControl {
		t.Fatalf("etag %q, cache-control %q", etag, rec.Header().Get("Cache-Control"))
	}
	rec = get(h, "/api/v1/havas/goyce-gulu", "If-None-Match", etag)
	if rec.Code != http.StatusNotModified || rec.Body.Len() != 0 {
		t.Fatalf("conditional GET: %d, %d bytes", rec.Code, rec.Body.Len())
	}
	if rec = get(h, "/api/v1/havas/goyce-gulu", "If-None-Match", `"other"`); rec.Code != 200 {
		t.Fatalf("stale etag: %d", rec.Code)
	}
}

func TestExport(t *testing.T) {
	rec := get(newTestAPI(t, nil), "/api/v1/publications/export?type=meqale")
	if rec.Code != 200 || !strings.HasPrefix(rec.Header().Get("Content-Type"), "text/plain") {
		t.Fatalf("%d %q", rec.Code, rec.Header().Get("Content-Type"))
	}
	if lines := strings.Count(rec.Body.String(), "\n"); lines != 2 {
		t.Fatalf("export has %d lines, want 2 articles:\n%s", lines, rec.Body)
	}
	if !strings.Contains(rec.Body.String(), "1. Müəllif B. Aşıq havalarının lad quruluşu haqqında (nümunə qeyd). Məqalə.\n") {
		t.Fatalf("export:\n%s", rec.Body)
	}
}

func TestRequestID(t *testing.T) {
	var logs bytes.Buffer
	h := newTestAPI(t, func(o *Options) {
		o.Logger = slog.New(WithRequestID(slog.NewJSONHandler(&logs, nil)))
	})
	rec := get(h, "/api/v1/health", "X-Request-ID", "cf-ray-123")
	if rec.Header().Get("X-Request-ID") != "cf-ray-123" || !strings.Contains(logs.String(), `"request_id":"cf-ray-123"`) {
		t.Fatalf("header %q, logs %s", rec.Header().Get("X-Request-ID"), logs.String())
	}
	rec = get(h, "/api/v1/health", "X-Request-ID", "bad id with spaces\n")
	if id := rec.Header().Get("X-Request-ID"); len(id) != 16 {
		t.Fatalf("malformed id must be replaced, got %q", id)
	}
}

func TestSearchRateLimit(t *testing.T) {
	h := newTestAPI(t, func(o *Options) {
		o.SearchLimit = RateLimit{PerMinute: 60, Burst: 2}
		o.TrustedProxy = config.ProxyCloudflare
	})
	for i := range 2 {
		if rec := get(h, "/api/v1/search?q=saz", "CF-Connecting-IP", "203.0.113.7"); rec.Code != 200 {
			t.Fatalf("request %d: %d", i, rec.Code)
		}
	}
	rec := get(h, "/api/v1/search?q=saz", "CF-Connecting-IP", "203.0.113.7")
	if rec.Code != http.StatusTooManyRequests || rec.Header().Get("Retry-After") != "1" {
		t.Fatalf("third request: %d retry-after %q", rec.Code, rec.Header().Get("Retry-After"))
	}
	if rec := get(h, "/api/v1/search?q=saz", "CF-Connecting-IP", "203.0.113.8"); rec.Code != 200 {
		t.Fatalf("other client: %d", rec.Code)
	}
	if rec := get(h, "/api/v1/havas"); rec.Code != 200 {
		t.Fatalf("other routes are not limited: %d", rec.Code)
	}
}

func TestLimiterRefills(t *testing.T) {
	l := newLimiter(discardLogger(), RateLimit{PerMinute: 60, Burst: 1}, config.ProxyNone)
	now := time.Unix(0, 0)
	l.now = func() time.Time { return now }
	if ok, _ := l.allow("k"); !ok {
		t.Fatal("first request must pass")
	}
	if ok, wait := l.allow("k"); ok || wait != time.Second {
		t.Fatalf("second: ok=%v wait=%v", ok, wait)
	}
	now = now.Add(time.Second)
	if ok, _ := l.allow("k"); !ok {
		t.Fatal("bucket must refill after a second")
	}
}

func TestRecoverPanics(t *testing.T) {
	h := recoverPanics(discardLogger(), http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		panic("boom")
	}))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/health", nil))
	if rec.Code != http.StatusInternalServerError || errorCode(t, rec) != "internal" {
		t.Fatalf("status = %d %s", rec.Code, rec.Body)
	}
}

// The public settings of the environment: the site key and nothing of the
// secret, also when there is none.
func TestConfig(t *testing.T) {
	for _, key := range []string{"", "0x4AAAAAAA_test-Key"} {
		h := newTestAPI(t, func(o *Options) {
			o.Env, o.TurnstileSiteKey, o.Turnstile = config.EnvProduction, key, TurnstileHTTP{Secret: "very-secret"}
		})
		rec := get(h, "/api/v1/config")
		if rec.Code != http.StatusOK || strings.TrimSpace(rec.Body.String()) != `{"turnstileSiteKey":"`+key+`","passwordReset":false}` {
			t.Errorf("%q: %d %s", key, rec.Code, rec.Body)
		}
	}
	if rec := get(newTestAPI(t, nil), "/api/v1/config?x=1"); rec.Code != http.StatusBadRequest {
		t.Errorf("unknown parameter: %d", rec.Code)
	}
}

// QA #249: the cursor holds the title of the last item, and titles of books
// are longer than any other parameter may be.
func TestLongTitlesDoNotEndAList(t *testing.T) {
	d := store.Dataset{}
	for i := range 45 {
		p := domain.Publication{ID: fmt.Sprintf("p-%02d", i), Slug: fmt.Sprintf("p-%02d", i), Title: "Kitab", Type: "kitab", SortKey: strings.Repeat("ə", 900) + fmt.Sprintf("%02d", i)}
		p.Workflow, p.Rights, p.SourceStatus = domain.WfPublished, domain.RightsOpen, domain.SrcConfirmed
		d.Publications = append(d.Publications, p)
	}
	h := newTestAPIWith(t, d, nil)
	seen := map[string]bool{}
	target := "/api/v1/publications?limit=10"
	for range 6 {
		rec := get(h, target)
		if rec.Code != http.StatusOK {
			t.Fatalf("after %d: %d %s", len(seen), rec.Code, rec.Body)
		}
		body := decode(t, rec)
		for _, it := range body["items"].([]any) {
			seen[it.(map[string]any)["slug"].(string)] = true
		}
		next, _ := body["nextCursor"].(string)
		if next == "" {
			break
		}
		target = "/api/v1/publications?limit=10&cursor=" + next
	}
	if len(seen) != 45 {
		t.Errorf("%d of 45", len(seen))
	}
	if rec := get(h, "/api/v1/publications?cursor="+strings.Repeat("a", maxCursorRunes+1)); rec.Code != http.StatusBadRequest {
		t.Errorf("a cursor without end: %d", rec.Code)
	}
}
