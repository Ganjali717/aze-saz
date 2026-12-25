package httpapi

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/getkin/kin-openapi/openapi3filter"
	"github.com/getkin/kin-openapi/routers/legacy"
)

func loadSpec(t *testing.T) *openapi3.T {
	t.Helper()
	loader := openapi3.NewLoader()
	doc, err := loader.LoadFromFile(filepath.Join("..", "..", "..", "docs", "api", "openapi.yaml"))
	if err != nil {
		t.Fatalf("load openapi.yaml: %v", err)
	}
	if err := doc.Validate(context.Background()); err != nil {
		t.Fatalf("openapi.yaml is invalid: %v", err)
	}
	return doc
}

// TestRoutesMatchSpec keeps the router and docs/api/openapi.yaml in step: a
// route without a contract, or a contract without a route, fails the build.
func TestRoutesMatchSpec(t *testing.T) {
	doc := loadSpec(t)
	var inSpec, inRouter []string
	for path, item := range doc.Paths.Map() {
		for method := range item.Operations() {
			inSpec = append(inSpec, method+" "+path)
		}
	}
	for _, rt := range Routes {
		inRouter = append(inRouter, rt.Method+" "+rt.Pattern)
	}
	for _, rt := range CMSRoutes {
		inRouter = append(inRouter, rt.Method+" "+rt.Pattern)
	}
	for _, rt := range FormRoutes {
		inRouter = append(inRouter, rt.Method+" "+rt.Pattern)
	}
	slices.Sort(inSpec)
	slices.Sort(inRouter)
	if !slices.Equal(inSpec, inRouter) {
		t.Fatalf("routes and openapi.yaml differ\nrouter: %v\nspec:   %v", inRouter, inSpec)
	}
	if len(inRouter) != 46+len(CMSRoutes)+len(FormRoutes) || len(Routes) != 46 {
		t.Fatalf("M3 has %d routes, want 46 public + %d CMS + %d forms", len(inRouter), len(CMSRoutes), len(FormRoutes))
	}
}

// TestResponsesMatchSpec validates real responses of every route, success and
// error, against the schemas in openapi.yaml.
func TestResponsesMatchSpec(t *testing.T) {
	doc := loadSpec(t)
	doc.Servers = openapi3.Servers{{URL: "http://portal.test/api/v1"}}
	router, err := legacy.NewRouter(doc)
	if err != nil {
		t.Fatal(err)
	}
	h := newTestAPI(t, nil)

	targets := []string{
		"/health", "/ready", "/meta", "/config", "/site", "/site/page?key=ashiqs", "/home", "/lineage",
		"/ashiqs", "/ashiqs?role=ustad&limit=2", "/ashiqs/numune-asiq-1", "/ashiqs/numune-asiq-1/poems", "/ashiqs/numune-asiq-1/havas",
		"/ashiqs/numune-asiq-1/media", "/ashiqs/numune-asiq-1/publications", "/ashiqs/numune-asiq-1/sources",
		"/havas", "/havas/goyce-gulu", "/havas/goyce-gulu/recordings", "/havas/goyce-gulu/notations",
		"/havas/goyce-gulu/poems", "/havas/goyce-gulu/publications", "/havas/goyce-gulu/sources",
		"/poems?genre=qosma", "/poems/qosma-numune-metn-1",
		"/publications", "/publications/export?type=kitab", "/publications/asiq-seneti-ve-musiqi-enenesi-numune", "/publications/asiq-seneti-ve-musiqi-enenesi-numune/pdf",
		"/media", "/media/konsert-arxiv-numunesi-1", "/notations",
		"/places", "/places/goyce", "/archive", "/archive/elyazma-numune-1",
		"/lessons", "/lessons/mizrab-texnikasi", "/news", "/news/yubiley-tedbirleri-plani",
		"/pages/goyce-medeni-muhit", "/sources/source-pending", "/search?q=goyce", "/search?q=qosma&type=sheir",
		"/glossary", "/images", "/images?subject=place", "/instruments", "/instruments/saz",
		// Error responses must match the Error schema too.
		"/ashiqs/asiq-yox", "/havas?limit=0",
	}
	covered := map[string]bool{}
	for _, target := range targets {
		t.Run(target, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "http://portal.test/api/v1"+target, nil)
			route, pathParams, err := router.FindRoute(req)
			if err != nil {
				t.Fatalf("no route in spec: %v", err)
			}
			covered[route.Path] = true
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)

			in := &openapi3filter.RequestValidationInput{Request: req, PathParams: pathParams, Route: route}
			if rec.Code < 400 {
				if err := openapi3filter.ValidateRequest(context.Background(), in); err != nil {
					t.Fatalf("request does not match spec: %v", err)
				}
			}
			out := &openapi3filter.ResponseValidationInput{
				RequestValidationInput: in, Status: rec.Code, Header: rec.Header(),
				Body:    io.NopCloser(bytes.NewReader(rec.Body.Bytes())),
				Options: &openapi3filter.Options{IncludeResponseStatus: true},
			}
			if err := openapi3filter.ValidateResponse(context.Background(), out); err != nil {
				t.Fatalf("response %d does not match spec: %v\n%s", rec.Code, err, truncate(rec.Body.String()))
			}
		})
	}
	for _, rt := range Routes {
		if !covered[rt.Pattern] {
			t.Errorf("route %s has no response check", rt.Pattern)
		}
	}
}

func truncate(s string) string {
	if len(s) > 600 {
		return s[:600] + "…"
	}
	return strings.TrimSpace(s)
}
