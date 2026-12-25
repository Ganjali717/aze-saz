package web

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// EM 2026-12-22/23: YouTube embeds only from youtube-nocookie, no picture
// from YouTube (covers are mirrored); scripts only from the site (and Turnstile); media origins
// from config, by origin only.
func TestCSP(t *testing.T) {
	p := CSP("https://acc.r2.example.com/goyce/x", "https://media.example.org/goyce-public/", "https://media.example.org/x", "", "javascript:alert(1)")
	dir := map[string]string{}
	for _, d := range strings.Split(p, "; ") {
		k, v, _ := strings.Cut(d, " ")
		dir[k] = v
	}
	want := map[string]string{
		"frame-src":   "https://www.youtube-nocookie.com https://challenges.cloudflare.com",
		"img-src":     "'self' data: blob: https://media.example.org",
		"media-src":   "'self' blob: https://media.example.org",
		"connect-src": "'self' https://challenges.cloudflare.com https://media.example.org https://acc.r2.example.com",
		"script-src":  "'self' https://challenges.cloudflare.com",
		"object-src":  "'none'",
		"default-src": "'self'",
	}
	for k, v := range want {
		if dir[k] != v {
			t.Errorf("%s = %q, want %q", k, dir[k], v)
		}
	}
	// The object store takes uploads and gives nothing: connect-src only.
	if strings.Count(p, "r2.example.com") != 1 || strings.Contains(CSP(""), "r2") {
		t.Errorf("object store in the policy: %s", p)
	}
	if strings.Contains(p, "youtube.com ") || strings.Contains(p, "ytimg") || strings.Contains(dir["script-src"], "unsafe") || strings.Contains(p, "javascript") {
		t.Fatalf("policy too wide: %s", p)
	}
}

// QA #220: pictures come from our own media hosts, on staging and on the
// real site, and from nowhere else: no Wikimedia, no wildcard.
func TestPicturesOfOurHostsOnly(t *testing.T) {
	for _, h := range []struct{ public, signed string }{
		{"https://cdn-staging.goycheashig.az", "https://media-staging.goycheashig.az"},
		{"https://cdn.goycheashig.az/", "https://media.goycheashig.az"},
	} {
		var img string
		for _, d := range strings.Split(CSP("", h.public, h.signed), "; ") {
			if strings.HasPrefix(d, "img-src ") {
				img = d
			}
		}
		if want := "img-src 'self' data: blob: " + strings.TrimSuffix(h.public, "/") + " " + h.signed; img != want {
			t.Errorf("%q, want %q", img, want)
		}
	}
}

// Audit A-008: every answer carries a CSP — pages, assets, API, Go errors —
// and a handler's own stricter policy (/_media) wins.
func TestSecurityHeadersEverywhere(t *testing.T) {
	page := CSP("", "https://media.example.org")
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/v1/ashiqs", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(`{}`)) })
	mux.HandleFunc("GET /_media/x", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
	})
	mux.HandleFunc("GET /boom", func(http.ResponseWriter, *http.Request) { panic("x") })
	mux.HandleFunc("GET /", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("<html>")) })
	h := SecurityHeaders(mux, page)
	for path, want := range map[string]string{
		"/": page, "/ashiqlar": page, "/assets/x.js": page,
		"/api/v1/ashiqs": APICSP, "/api/v1/nope": APICSP, "/api": APICSP,
		"/_media/x": "default-src 'none'; sandbox", "/_media/missing": MediaCSP,
	} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, path, nil))
		if got := rec.Header().Get("Content-Security-Policy"); got != want {
			t.Errorf("%s (%d): CSP %q, want %q", path, rec.Code, got, want)
		}
		if rec.Header().Get("X-Content-Type-Options") != "nosniff" {
			t.Errorf("%s: no nosniff", path)
		}
	}
	// A wrong method (405 from the mux) still carries the policy.
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequestWithContext(t.Context(), http.MethodDelete, "/api/v1/ashiqs", nil))
	if rec.Code != http.StatusMethodNotAllowed || rec.Header().Get("Content-Security-Policy") != APICSP {
		t.Errorf("405: %d %q", rec.Code, rec.Header().Get("Content-Security-Policy"))
	}
	for _, need := range []string{"https://www.youtube-nocookie.com", "https://challenges.cloudflare.com", "https://media.example.org"} {
		if !strings.Contains(page, need) {
			t.Errorf("page CSP lacks %s", need)
		}
	}
}
