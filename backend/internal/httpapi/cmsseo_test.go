package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// The site answers a redirected path with 301 (GET/HEAD only, query kept);
// /api is never redirected. noindex pages leave the sitemap, and the CMS
// rebuilds it on demand.
func TestRedirectsAndSitemap(t *testing.T) {
	e := newCMSEnv(t)
	e.h = newTestAPI(t, func(o *Options) {
		o.CMS = e.svc
		o.Env = config.EnvProduction
		o.BaseURL = testOrigin
		o.LoginLimit = RateLimit{PerMinute: 600, Burst: 600}
		o.Web = http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("spa")) })
	})
	ctx := context.Background()
	e.repo.PutItem(cms.ItemDoc{Kind: domain.KindAshiq, ID: "ashiq-1", Workflow: domain.WfPublished,
		Fields: json.RawMessage(`{"id":"ashiq-1","slug":"numune-asiq-1"}`)})
	if err := e.repo.PutSEO(ctx, domain.KindAshiq, "ashiq-1", cms.SEO{NoIndex: true}); err != nil {
		t.Fatal(err)
	}
	c, x := e.login(t, cms.RoleScienceEditor)
	if rec := e.do("POST", "/api/v1/cms/redirects", map[string]string{"from": "/kohne", "to": "/ashiq/x"}, c, x); rec.Code != http.StatusOK {
		t.Fatalf("add redirect: %d %s", rec.Code, rec.Body)
	}
	get := func(method, path string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		e.h.ServeHTTP(rec, httptest.NewRequest(method, path, nil))
		return rec
	}
	if rec := get("GET", "/kohne?tab=bio"); rec.Code != http.StatusMovedPermanently || rec.Header().Get("Location") != "/ashiq/x?tab=bio" {
		t.Fatalf("301: %d %q", rec.Code, rec.Header().Get("Location"))
	}
	// One redirect serves every language.
	if rec := get("GET", "/ru/kohne?tab=bio"); rec.Code != http.StatusMovedPermanently || rec.Header().Get("Location") != "/ru/ashiq/x?tab=bio" {
		t.Fatalf("301 in Russian: %d %q", rec.Code, rec.Header().Get("Location"))
	}
	if rec := get("HEAD", "/kohne/"); rec.Code != http.StatusMovedPermanently {
		t.Fatalf("HEAD with slash: %d", rec.Code)
	}
	if rec := get("POST", "/kohne"); rec.Code == http.StatusMovedPermanently {
		t.Fatal("POST redirected")
	}
	if rec := get("GET", "/ashiq/x"); rec.Code != http.StatusOK || rec.Body.String() != "spa" {
		t.Fatalf("target: %d %s", rec.Code, rec.Body)
	}

	sm := get("GET", "/sitemap.xml").Body.String()
	if strings.Contains(sm, "/ashiq/numune-asiq-1<") || !strings.Contains(sm, "/ashiq/numune-asiq-2<") {
		t.Fatalf("noindex page in sitemap or other page missing:\n%.400s", sm)
	}
	if err := e.repo.PutSEO(ctx, domain.KindAshiq, "ashiq-1", cms.SEO{}); err != nil {
		t.Fatal(err)
	}
	rec := e.do("POST", "/api/v1/cms/sitemap/rebuild", nil, c, x)
	var st sitemapStatus
	if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &st) != nil || st.URLs == 0 || !strings.HasSuffix(st.URL, "/sitemap.xml") {
		t.Fatalf("rebuild: %d %s", rec.Code, rec.Body)
	}
	if sm := get("GET", "/sitemap.xml").Body.String(); !strings.Contains(sm, "/ashiq/numune-asiq-1<") {
		t.Fatal("page back in index not in rebuilt sitemap")
	}
	if a := e.repo.Actions(); a[len(a)-1] != "sitemap_rebuilt" {
		t.Fatalf("rebuild not audited: %v", a[len(a)-3:])
	}
}
