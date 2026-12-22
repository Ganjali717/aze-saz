package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

// BenchmarkRoutes is a reference for the origin latency budget (p95 < 100 ms,
// ARCHITECTURE §13) on the in-memory store. Run: go test -bench Routes ./internal/httpapi/
func BenchmarkRoutes(b *testing.B) {
	t := &testing.T{}
	h := newTestAPI(t, func(o *Options) { o.SearchLimit = RateLimit{PerMinute: 1 << 30, Burst: 1 << 30} })
	for _, target := range []string{
		"/api/v1/home", "/api/v1/ashiqs", "/api/v1/ashiqs/numune-asiq-2", "/api/v1/havas/goyce-gulu",
		"/api/v1/search?q=goyce", "/api/v1/meta",
	} {
		b.Run(target, func(b *testing.B) {
			req := httptest.NewRequest(http.MethodGet, target, nil)
			for b.Loop() {
				rec := httptest.NewRecorder()
				h.ServeHTTP(rec, req)
				if rec.Code != http.StatusOK {
					b.Fatalf("%s: %d", target, rec.Code)
				}
			}
		})
	}
}
