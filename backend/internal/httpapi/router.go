// Package httpapi exposes the portal over HTTP: routing, handlers and
// middleware. Handlers live one file per resource; shared code is in
// router.go, middleware.go, params.go and respond.go.
package httpapi

import (
	"context"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
	"github.com/Ganjali717/aze-saz/backend/internal/web"
)

// BuildInfo identifies the running binary; values are injected with -ldflags.
type BuildInfo struct {
	Version string `json:"version"`
	Commit  string `json:"commit"`
}

// Options configures the API handler.
type Options struct {
	Logger       *slog.Logger
	Build        BuildInfo
	Catalog      *service.Catalog
	Ready        func(context.Context) map[string]error
	TrustedProxy config.TrustedProxy
	SearchLimit  RateLimit
	// Env and BaseURL drive robots.txt and sitemap.xml (SEO, M2.6).
	Env     config.Env
	BaseURL string
	// CMS is nil when there is no database: CMS and form routes answer 503.
	CMS       *cms.Service
	Turnstile Turnstile
	// TurnstileSiteKey is public; "" = the forms show no check.
	TurnstileSiteKey string
	LoginLimit       RateLimit
	FormLimit        RateLimit
	// ExportLimit is per user (files of the office lists).
	ExportLimit RateLimit
	// Media is nil without object storage (S3_ENDPOINT): no uploads.
	Media *MediaOptions
	// Web serves the built SPA for every path outside /api (WEB_DIR, M4).
	Web http.Handler
	// PublicCacheTTL > 0 keeps public API answers in a bounded LRU for that
	// long (M4.1); 0 (tests) turns it off.
	PublicCacheTTL time.Duration
}

// DefaultSearchLimit allows a typing user plenty of headroom: the search
// overlay queries as the user types.
var DefaultSearchLimit = RateLimit{PerMinute: 60, Burst: 20}

// cacheMode says how a route's responses may be cached.
type cacheMode int

const (
	cachePublic cacheMode = iota // ETag + public Cache-Control
	cacheNone                    // no-store (health, ready)
)

// Route is one entry of the route table; the OpenAPI contract test compares
// this table with docs/api/openapi.yaml.
type Route struct {
	Method  string
	Pattern string // path under /api/v1, with {params}
	cache   cacheMode
	limited bool
	handler func(*api, http.ResponseWriter, *http.Request)
}

// Routes is the public API v1 (docs/api/ENDPOINTS.md §1–2).
var Routes = []Route{
	{Method: "GET", Pattern: "/health", cache: cacheNone, handler: (*api).health},
	{Method: "GET", Pattern: "/ready", cache: cacheNone, handler: (*api).ready},
	{Method: "GET", Pattern: "/meta", handler: (*api).meta},
	{Method: "GET", Pattern: "/site", handler: (*api).site},
	{Method: "GET", Pattern: "/site/page", handler: (*api).sitePage},
	{Method: "GET", Pattern: "/config", handler: (*api).config},
	{Method: "GET", Pattern: "/home", handler: (*api).home},

	{Method: "GET", Pattern: "/ashiqs", handler: (*api).ashiqs},
	{Method: "GET", Pattern: "/ashiqs/{slug}", handler: (*api).ashiq},
	{Method: "GET", Pattern: "/ashiqs/{slug}/poems", handler: (*api).ashiqPoems},
	{Method: "GET", Pattern: "/ashiqs/{slug}/havas", handler: (*api).ashiqHavas},
	{Method: "GET", Pattern: "/ashiqs/{slug}/media", handler: (*api).ashiqMedia},
	{Method: "GET", Pattern: "/ashiqs/{slug}/publications", handler: (*api).ashiqPublications},
	{Method: "GET", Pattern: "/ashiqs/{slug}/sources", handler: (*api).ashiqSources},
	{Method: "GET", Pattern: "/lineage", handler: (*api).lineage},

	{Method: "GET", Pattern: "/havas", handler: (*api).havas},
	{Method: "GET", Pattern: "/havas/{slug}", handler: (*api).hava},
	{Method: "GET", Pattern: "/havas/{slug}/recordings", handler: (*api).havaRecordings},
	{Method: "GET", Pattern: "/havas/{slug}/notations", handler: (*api).havaNotations},
	{Method: "GET", Pattern: "/havas/{slug}/poems", handler: (*api).havaPoems},
	{Method: "GET", Pattern: "/havas/{slug}/publications", handler: (*api).havaPublications},
	{Method: "GET", Pattern: "/havas/{slug}/sources", handler: (*api).havaSources},

	{Method: "GET", Pattern: "/poems", handler: (*api).poems},
	{Method: "GET", Pattern: "/poems/{slug}", handler: (*api).poem},

	{Method: "GET", Pattern: "/publications", handler: (*api).publications},
	{Method: "GET", Pattern: "/publications/export", handler: (*api).publicationsExport},
	{Method: "GET", Pattern: "/publications/{slug}/pdf", cache: cacheNone, handler: (*api).publicationPDF},
	{Method: "GET", Pattern: "/publications/{slug}", handler: (*api).publication},

	{Method: "GET", Pattern: "/media", handler: (*api).media},
	{Method: "GET", Pattern: "/media/{slug}", handler: (*api).mediaItem},
	{Method: "GET", Pattern: "/notations", handler: (*api).notations},

	{Method: "GET", Pattern: "/places", handler: (*api).places},
	{Method: "GET", Pattern: "/places/{slug}", handler: (*api).place},
	{Method: "GET", Pattern: "/archive", handler: (*api).archive},
	{Method: "GET", Pattern: "/archive/{slug}", handler: (*api).archiveItem},
	{Method: "GET", Pattern: "/lessons", handler: (*api).lessons},
	{Method: "GET", Pattern: "/lessons/{slug}", handler: (*api).lesson},
	{Method: "GET", Pattern: "/news", handler: (*api).news},
	{Method: "GET", Pattern: "/news/{slug}", handler: (*api).newsItem},

	{Method: "GET", Pattern: "/pages/{slug}", handler: (*api).page},
	{Method: "GET", Pattern: "/sources/{id}", handler: (*api).source},
	{Method: "GET", Pattern: "/search", limited: true, handler: (*api).search},
	{Method: "GET", Pattern: "/glossary", handler: (*api).glossary},
	{Method: "GET", Pattern: "/images", handler: (*api).images},
	{Method: "GET", Pattern: "/instruments", handler: (*api).instruments},
	{Method: "GET", Pattern: "/instruments/{slug}", handler: (*api).instrument},
}

const apiPrefix = "/api/v1"

// probeMethods are tried when a path has no route for the request method, to
// tell 405 apart from 404.
var probeMethods = []string{
	http.MethodGet, http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete,
}

const fallbackPattern = "/"

type api struct {
	mux           *http.ServeMux
	opts          Options
	catalog       *service.Catalog
	cms           *cms.Service
	clientIP      func(*http.Request) string
	exportLimiter *limiter
	exporting     chan struct{} // files being made now
	sitemaps      sitemapCache
	micros        []*microCache // public caches, emptied after every CMS change
}

// contentChanged empties every public cache after a CMS change: the site
// shows the change at once; the 30 s TTL is only the fallback.
func (a *api) contentChanged() {
	for _, m := range a.micros {
		m.purge()
	}
	a.sitemaps.mu.Lock()
	a.sitemaps.xml = nil
	a.sitemaps.mu.Unlock()
}

// New returns the root handler of the API with all middleware applied.
func New(opts Options) http.Handler {
	if opts.SearchLimit == (RateLimit{}) {
		opts.SearchLimit = DefaultSearchLimit
	}
	if opts.LoginLimit == (RateLimit{}) {
		opts.LoginLimit = DefaultLoginLimit
	}
	if opts.FormLimit == (RateLimit{}) {
		opts.FormLimit = DefaultFormLimit
	}
	if opts.ExportLimit == (RateLimit{}) {
		opts.ExportLimit = DefaultExportLimit
	}
	a := &api{mux: http.NewServeMux(), opts: opts, catalog: opts.Catalog, cms: opts.CMS}
	searchLimiter := newLimiter(opts.Logger, opts.SearchLimit, opts.TrustedProxy)
	var micro *microCache
	if a.opts.PublicCacheTTL > 0 {
		micro = newMicroCache(a.opts.PublicCacheTTL)
		a.micros = append(a.micros, micro)
		if a.opts.Web != nil {
			// Site pages and files: per-route heads cost catalog lookups.
			web := newMicroCache(a.opts.PublicCacheTTL)
			a.micros = append(a.micros, web)
			a.opts.Web = web.wrap(a.opts.Web)
		}
	}
	for _, rt := range Routes {
		handle := rt.handler
		var h http.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { handle(a, w, r) })
		h = inLanguage(h)
		if rt.cache == cachePublic {
			if micro != nil && !rt.limited {
				h = micro.wrap(h)
			}
			h = cached(h)
		} else {
			h = noStore(h)
		}
		if rt.limited {
			h = searchLimiter.middleware(h)
		}
		a.mux.Handle(rt.Method+" "+apiPrefix+rt.Pattern, h)
	}
	a.registerCMS()
	a.registerForms()
	a.registerMedia()
	// Site-level SEO files live at the root, outside /api/v1 and the OpenAPI
	// contract. Cached like public API responses.
	a.mux.Handle("GET /theme.css", http.HandlerFunc(a.themeCSS))
	a.mux.Handle("GET /robots.txt", http.HandlerFunc(a.robots))
	a.mux.Handle("GET /sitemap.xml", cached(http.HandlerFunc(a.sitemap)))
	a.mux.HandleFunc(fallbackPattern, a.fallback)

	logger := opts.Logger
	return requestID(recoverPanics(logger, logRequests(logger, refuseNUL(limitBody(a.mux)))))
}

// refuseNUL answers 400 to an address with a zero byte: PostgreSQL has no
// such text, and every search or filter with one ended in a 500 (QA #238).
func refuseNUL(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		bad := strings.ContainsRune(r.URL.Path, 0)
		for _, vs := range r.URL.Query() {
			bad = bad || slices.ContainsFunc(vs, func(v string) bool { return strings.ContainsRune(v, 0) })
		}
		if bad {
			writeError(w, http.StatusBadRequest, "bad_request", "the address has a zero byte")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// fallback answers every request no route matched. The SPA is not served by
// the API yet (ARCHITECTURE §9, stage M4), so everything here is a JSON error.
func (a *api) fallback(w http.ResponseWriter, r *http.Request) {
	if a.opts.Web != nil && !strings.HasPrefix(r.URL.Path, apiPrefix+"/") && r.URL.Path != apiPrefix {
		if r.Method == http.MethodGet || r.Method == http.MethodHead {
			// One redirect of the editors serves the page in every language.
			lang, page := web.SplitLang(r.URL.Path)
			if to, ok := a.cms.Redirect(r.Context(), page); ok {
				if to0, _ := web.SplitLang(to); strings.HasPrefix(to, "/") && to0 == web.Languages()[0] {
					to = web.InLang(lang, to)
				}
				if r.URL.RawQuery != "" && !strings.Contains(to, "?") {
					to += "?" + r.URL.RawQuery
				}
				http.Redirect(w, r, to, http.StatusMovedPermanently)
				return
			}
		}
		if a.maintenanceClosed(r) {
			// The SPA shows the maintenance message from GET /site.
			w.Header().Set("Retry-After", "3600")
			w.Header().Set("X-Robots-Tag", "noindex")
			a.opts.Web.ServeHTTP(&statusWriter{ResponseWriter: w, status: http.StatusServiceUnavailable}, r)
			return
		}
		a.opts.Web.ServeHTTP(w, r)
		return
	}
	if allowed := a.allowedMethods(r); len(allowed) > 0 {
		w.Header().Set("Allow", strings.Join(allowed, ", "))
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed",
			"method "+r.Method+" is not allowed for "+r.URL.Path)
		return
	}
	writeError(w, http.StatusNotFound, "not_found", "no resource at "+r.URL.Path)
}

func (a *api) allowedMethods(r *http.Request) []string {
	var allowed []string
	for _, m := range probeMethods {
		probe := r.Clone(r.Context())
		probe.Method = m
		if _, pattern := a.mux.Handler(probe); pattern != fallbackPattern {
			allowed = append(allowed, m)
		}
	}
	return allowed
}
