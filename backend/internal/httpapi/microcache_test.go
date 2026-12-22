package httpapi

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"
)

// The public micro-cache serves a repeat from memory until its TTL, keeps
// only 200 answers and stays within its entry and byte bounds.
func TestMicroCache(t *testing.T) {
	calls := 0
	status := http.StatusOK
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_, _ = fmt.Fprintf(w, `{"path":%q,"n":%d}`, r.URL.RequestURI(), calls)
	})
	c := newMicroCache(30 * time.Second)
	now := time.Date(2026, 12, 22, 9, 0, 0, 0, time.UTC)
	c.now = func() time.Time { return now }
	get := func(p string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		c.wrap(h).ServeHTTP(rec, httptest.NewRequest("GET", p, nil))
		return rec
	}
	a, b := get("/home"), get("/home")
	if calls != 1 || a.Body.String() != b.Body.String() || b.Header().Get("Content-Type") != "application/json" {
		t.Fatalf("repeat not cached: calls=%d %s / %s", calls, a.Body, b.Body)
	}
	now = now.Add(31 * time.Second)
	if get("/home"); calls != 2 {
		t.Fatal("served after TTL")
	}
	status = http.StatusNotFound
	get("/ashiqs/x")
	get("/ashiqs/x")
	if calls != 4 {
		t.Fatalf("404 cached: calls=%d", calls)
	}
	status = http.StatusOK
	c.maxEntries = 3
	for i := range 10 {
		get(fmt.Sprintf("/p/%d", i))
	}
	if c.ll.Len() != 3 || len(c.items) != 3 {
		t.Fatalf("entries %d, want 3", c.ll.Len())
	}
	c.maxBytes = 40
	get("/q")
	if c.bytes > 40 {
		t.Fatalf("bytes %d over bound", c.bytes)
	}
}

// Fifty concurrent misses for one key run the handler once.
func TestMicroCacheCoalesces(t *testing.T) {
	var mu sync.Mutex
	calls := 0
	h := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		mu.Lock()
		calls++
		mu.Unlock()
		time.Sleep(50 * time.Millisecond)
		_, _ = w.Write([]byte("ok"))
	})
	wrapped := newMicroCache(time.Minute).wrap(h)
	var wg sync.WaitGroup
	for range 50 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			rec := httptest.NewRecorder()
			wrapped.ServeHTTP(rec, httptest.NewRequest("GET", "/home", nil))
			if rec.Body.String() != "ok" {
				t.Errorf("body %q", rec.Body)
			}
		}()
	}
	wg.Wait()
	if calls != 1 {
		t.Fatalf("handler ran %d times", calls)
	}
}

// What is never cached (EM 2026-12-22): requests with a CMS session,
// answers that set a cookie or say private/no-store, drafts and restricted
// items, /api/v1/cms/*. The key holds path, query and language.
func TestMicroCacheRules(t *testing.T) {
	calls := 0
	var body string
	var setCookie, private bool
	h := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls++
		if setCookie {
			w.Header().Set("Set-Cookie", "x=1")
		}
		if private {
			w.Header().Set("Cache-Control", "private")
		}
		_, _ = w.Write([]byte(body))
	})
	c := newMicroCache(time.Minute)
	get := func(path string, hdr map[string]string) {
		r := httptest.NewRequest("GET", path, nil)
		for k, v := range hdr {
			r.Header.Set(k, v)
		}
		c.wrap(h).ServeHTTP(httptest.NewRecorder(), r)
	}
	twice := func(name, path string, hdr map[string]string, wantCalls int) {
		t.Helper()
		calls = 0
		c.purge()
		get(path, hdr)
		get(path, hdr)
		if calls != wantCalls {
			t.Errorf("%s: handler ran %d times, want %d", name, calls, wantCalls)
		}
	}
	body = `{"items":[]}`
	twice("plain answer", "/api/v1/home", nil, 1)
	twice("session cookie", "/api/v1/home", map[string]string{"Cookie": sessionCookieDev + "=abc"}, 2)
	twice("secure session cookie", "/api/v1/home", map[string]string{"Cookie": sessionCookieSecure + "=abc"}, 2)
	twice("other cookie is fine", "/api/v1/home", map[string]string{"Cookie": "theme=dark"}, 1)
	twice("cms path", "/api/v1/cms/items", nil, 2)
	setCookie = true
	twice("Set-Cookie answer", "/api/v1/home", nil, 2)
	setCookie, private = false, true
	twice("private answer", "/api/v1/home", nil, 2)
	private = false
	body = `{"slug":"x","isDraft":true}`
	twice("draft", "/api/v1/ashiqs/x", nil, 2)
	body = `{"slug":"m","rights":"restricted"}`
	twice("restricted", "/api/v1/media/m", nil, 2)

	body = `{"items":[]}`
	calls = 0
	c.purge()
	get("/api/v1/ashiqs?letter=A", nil)
	get("/api/v1/ashiqs?letter=B", nil)
	get("/api/v1/ashiqs?letter=A", map[string]string{"Accept-Language": "ru-RU,ru;q=0.9"})
	get("/api/v1/ashiqs?letter=A", map[string]string{"Accept-Language": "ru"})
	if calls != 3 {
		t.Fatalf("key by path+query+language: %d calls, want 3", calls)
	}
}
