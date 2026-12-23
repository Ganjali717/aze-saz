package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/config"
)

// A CMS change empties the public caches at once; a failed CMS request and
// a read do not.
func TestCMSChangePurgesPublicCache(t *testing.T) {
	e := newCMSEnv(t)
	webCalls := 0
	e.h = newTestAPI(t, func(o *Options) {
		o.CMS = e.svc
		o.Env = config.EnvProduction
		o.BaseURL = testOrigin
		o.LoginLimit = RateLimit{PerMinute: 600, Burst: 600}
		o.PublicCacheTTL = time.Hour
		o.Web = http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			webCalls++
			_, _ = w.Write([]byte("spa"))
		})
	})
	page := func() {
		rec := httptest.NewRecorder()
		e.h.ServeHTTP(rec, httptest.NewRequest("GET", "/ashiqlar", nil))
	}
	page()
	page()
	if webCalls != 1 {
		t.Fatalf("page not cached: %d", webCalls)
	}
	c, x := e.login(t, cms.RoleSuperAdmin)
	if rec := e.do("GET", "/api/v1/cms/items/ashiq/ashiq-x", nil, c, x); rec.Code != http.StatusOK {
		t.Fatalf("read: %d", rec.Code)
	}
	page()
	if webCalls != 1 {
		t.Fatal("a CMS read emptied the cache")
	}
	if rec := e.do("PUT", "/api/v1/cms/redirects/1", map[string]string{}, c, x); rec.Code < 400 {
		t.Fatalf("expected a failing request, got %d", rec.Code)
	}
	page()
	if webCalls != 1 {
		t.Fatal("a failed CMS request emptied the cache")
	}
	var doc map[string]any
	rec := e.do("GET", "/api/v1/cms/items/ashiq/ashiq-x", nil, c, x)
	if err := json.Unmarshal(rec.Body.Bytes(), &doc); err != nil {
		t.Fatal(err)
	}
	body := map[string]any{"rev": doc["rev"], "editorial": doc["editorial"], "fields": map[string]any{"slug": "x", "displayName": "Yeni ad"}}
	if rec := e.do("PUT", "/api/v1/cms/items/ashiq/ashiq-x", body, c, x); rec.Code != http.StatusOK {
		t.Fatalf("save: %d %s", rec.Code, strings.TrimSpace(rec.Body.String()))
	}
	page()
	if webCalls != 2 {
		t.Fatalf("save did not empty the cache: %d", webCalls)
	}
}
