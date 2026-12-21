// Package httpapi exposes the portal over HTTP: routing, handlers and middleware.
package httpapi

import (
	"log/slog"
	"net/http"
	"strings"
)

// BuildInfo identifies the running binary; values are injected with -ldflags.
type BuildInfo struct {
	Version string `json:"version"`
	Commit  string `json:"commit"`
}

// probeMethods are tried when a path has no route for the request method, to
// tell 405 apart from 404.
var probeMethods = []string{
	http.MethodGet, http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete,
}

const fallbackPattern = "/"

type api struct {
	mux   *http.ServeMux
	build BuildInfo
}

// New returns the root handler of the API with all middleware applied.
func New(logger *slog.Logger, build BuildInfo) http.Handler {
	a := &api{mux: http.NewServeMux(), build: build}

	a.mux.HandleFunc("GET /api/v1/health", a.health)
	a.mux.HandleFunc(fallbackPattern, a.fallback)

	return recoverPanics(logger, logRequests(logger, a.mux))
}

type healthResponse struct {
	Status string `json:"status"`
	BuildInfo
}

func (a *api) health(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, healthResponse{Status: "ok", BuildInfo: a.build})
}

// fallback answers every request no route matched. The SPA is not served by
// the API yet (ARCHITECTURE §9, stage M4), so everything here is a JSON error.
func (a *api) fallback(w http.ResponseWriter, r *http.Request) {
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
