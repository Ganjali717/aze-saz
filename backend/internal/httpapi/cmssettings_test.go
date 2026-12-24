package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/config"
)

// Maintenance answers site pages with 503 (the SPA shows the message from
// /site); the CMS, files and the API stay open.
func TestMaintenanceMode(t *testing.T) {
	e := newCMSEnv(t)
	e.h = newTestAPI(t, func(o *Options) {
		o.CMS = e.svc
		o.Env = config.EnvProduction
		o.BaseURL = testOrigin
		o.LoginLimit = RateLimit{PerMinute: 600, Burst: 600}
		o.Web = http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("spa")) })
	})
	msg := "Texniki işlər"
	if _, err := e.svc.SetSiteSettings(context.Background(), cms.Principal{UserID: "00000000-0000-4000-8000-000000000001", Email: "a@test.az", Role: cms.RoleSuperAdmin},
		cms.SiteSettings{Maintenance: cms.Maintenance{On: true, Message: &msg}}); err != nil {
		t.Fatal(err)
	}
	get := func(p string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		e.h.ServeHTTP(rec, httptest.NewRequest("GET", p, nil))
		return rec
	}
	if rec := get("/ashiqlar"); rec.Code != http.StatusServiceUnavailable || rec.Body.String() != "spa" || rec.Header().Get("Retry-After") == "" {
		t.Fatalf("page: %d %q", rec.Code, rec.Body)
	}
	for _, p := range []string{"/cms/login", "/assets/index-1.js", "/favicon.ico", "/api/v1/meta"} {
		if rec := get(p); rec.Code == http.StatusServiceUnavailable {
			t.Errorf("%s closed by maintenance", p)
		}
	}
	rec := get("/api/v1/site")
	var doc cms.PublicSite
	if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &doc) != nil || !doc.Maintenance.On || *doc.Maintenance.Message != msg {
		t.Fatalf("/site: %d %s", rec.Code, rec.Body)
	}
}

// The settings take the links without a proof off the site.
func TestLineageHidesUnproven(t *testing.T) {
	e := newCMSEnv(t)
	e.h = newTestAPI(t, func(o *Options) { o.CMS = e.svc })
	edges := func() int {
		rec := httptest.NewRecorder()
		e.h.ServeHTTP(rec, httptest.NewRequest("GET", "/api/v1/lineage", nil))
		var l struct{ Edges []struct{ From string } }
		if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &l) != nil || l.Edges == nil {
			t.Fatalf("%d %s", rec.Code, rec.Body)
		}
		return len(l.Edges)
	}
	if edges() == 0 {
		t.Fatal("no links to hide")
	}
	if _, err := e.svc.SetSiteSettings(context.Background(), cms.Principal{UserID: "00000000-0000-4000-8000-000000000001", Email: "a@test.az", Role: cms.RoleSuperAdmin},
		cms.SiteSettings{Lineage: cms.LineageShow{HideUnproven: true}}); err != nil {
		t.Fatal(err)
	}
	if n := edges(); n != 0 {
		t.Errorf("%d links without a source are still there", n)
	}
}
