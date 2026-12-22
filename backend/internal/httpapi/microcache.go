package httpapi

import (
	"container/list"
	"net/http"
	"strings"
	"sync"
	"time"
)

// microCache keeps rendered public API responses for a short TTL, so a
// burst of the same requests (the home page under load) costs one database
// round instead of hundreds. It is an LRU bounded by entry count and total
// bytes (EM M4.1: no unbounded caches). Only 200 answers of anonymous GET
// routes marked cachePublic are kept; CMS changes show after at most TTL.
type microCache struct {
	ttl        time.Duration
	maxEntries int
	maxBytes   int
	maxEntry   int

	mu       sync.Mutex
	inflight map[string]chan struct{} // misses being computed: others wait
	ll       *list.List
	items    map[string]*list.Element
	bytes    int
	now      func() time.Time
}

type microEntry struct {
	key     string
	header  http.Header
	body    []byte
	expires time.Time
}

func newMicroCache(ttl time.Duration) *microCache {
	return &microCache{ttl: ttl, maxEntries: 512, maxBytes: 8 << 20, maxEntry: 512 << 10,
		ll: list.New(), items: map[string]*list.Element{}, inflight: map[string]chan struct{}{}, now: time.Now}
}

func (c *microCache) get(key string) (*microEntry, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	el, ok := c.items[key]
	if !ok {
		return nil, false
	}
	e := el.Value.(*microEntry)
	if c.now().After(e.expires) {
		c.remove(el)
		return nil, false
	}
	c.ll.MoveToFront(el)
	return e, true
}

func (c *microCache) put(e *microEntry) {
	if len(e.body) > c.maxEntry {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if el, ok := c.items[e.key]; ok {
		c.remove(el)
	}
	c.items[e.key] = c.ll.PushFront(e)
	c.bytes += len(e.body)
	for c.ll.Len() > c.maxEntries || c.bytes > c.maxBytes {
		c.remove(c.ll.Back())
	}
}

func (c *microCache) remove(el *list.Element) {
	e := el.Value.(*microEntry)
	c.ll.Remove(el)
	delete(c.items, e.key)
	c.bytes -= len(e.body)
}

// wrap serves next through the cache.
func (c *microCache) wrap(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			next.ServeHTTP(w, r)
			return
		}
		// The site answers gzip or plain by Accept-Encoding.
		key := r.URL.RequestURI()
		if acceptsGzip(r) {
			key += "\x00gz"
		}
		serve := func(e *microEntry) {
			for k, v := range e.header {
				w.Header()[k] = v
			}
			_, _ = w.Write(e.body)
		}
		if e, ok := c.get(key); ok {
			serve(e)
			return
		}
		// One request per key computes a miss; concurrent ones wait for it
		// (no thundering herd when a popular entry expires under load).
		c.mu.Lock()
		if ch, busy := c.inflight[key]; busy {
			c.mu.Unlock()
			select {
			case <-ch:
			case <-r.Context().Done():
				return
			}
			if e, ok := c.get(key); ok {
				serve(e)
				return
			}
		} else {
			ch := make(chan struct{})
			c.inflight[key] = ch
			c.mu.Unlock()
			defer func() {
				c.mu.Lock()
				delete(c.inflight, key)
				c.mu.Unlock()
				close(ch)
			}()
		}
		buf := &bufferedWriter{header: http.Header{}, status: http.StatusOK}
		next.ServeHTTP(buf, r)
		for k, v := range buf.header {
			w.Header()[k] = v
		}
		if buf.status != http.StatusOK {
			w.WriteHeader(buf.status)
		} else {
			c.put(&microEntry{key: key, header: buf.header.Clone(), body: append([]byte(nil), buf.body.Bytes()...), expires: c.now().Add(c.ttl)})
		}
		_, _ = w.Write(buf.body.Bytes())
	})
}

func acceptsGzip(r *http.Request) bool {
	for _, part := range strings.Split(r.Header.Get("Accept-Encoding"), ",") {
		enc, q, _ := strings.Cut(strings.TrimSpace(part), ";")
		if strings.EqualFold(strings.TrimSpace(enc), "gzip") && strings.ReplaceAll(q, " ", "") != "q=0" {
			return true
		}
	}
	return false
}
