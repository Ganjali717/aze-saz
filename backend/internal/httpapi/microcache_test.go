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
