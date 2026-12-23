package web

import (
	"net/http"
	"net/url"
	"strings"
)

// Third-party origins the site may use, each for one reason:
//   - YouTube media (EM 2026-12-22): the embed is youtube-nocookie and loads
//     only after a click. Covers are our own copies in the public bucket
//     (EM 23.12), so i.ytimg.com is not allowed.
//   - Cloudflare Turnstile on the public forms: script, frame and its calls.
const (
	youtubeEmbed = "https://www.youtube-nocookie.com"
	turnstile    = "https://challenges.cloudflare.com"
)

// CSP is the Content-Security-Policy of the site's pages. uploadTo is the
// object store the CMS sends large files to (S3_ENDPOINT, connect-src only,
// EM 23.12; "" = none). mediaBases are the
// media URL prefixes (MEDIA_PUBLIC_BASE, MEDIA_SIGNED_BASE); only their
// origins are used. style-src keeps 'unsafe-inline' until the nonce work
// (plan item 5); scripts are 'self' only.
func CSP(uploadTo string, mediaBases ...string) string {
	var media []string
	for _, b := range mediaBases {
		if o := origin(b); o != "" && !contains(media, o) {
			media = append(media, o)
		}
	}
	up := ""
	if o := origin(uploadTo); o != "" && !contains(media, o) {
		up = " " + o
	}
	m := ""
	if len(media) > 0 {
		m = " " + strings.Join(media, " ")
	}
	return strings.Join([]string{
		"default-src 'self'",
		"base-uri 'self'",
		"object-src 'none'",
		"frame-ancestors 'none'",
		"form-action 'self'",
		"script-src 'self' " + turnstile,
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' data: blob:" + m,
		"media-src 'self' blob:" + m,
		"connect-src 'self' " + turnstile + m + up,
		"font-src 'self'",
		"frame-src " + youtubeEmbed + " " + turnstile,
		"worker-src 'self' blob:",
		"manifest-src 'self'",
	}, "; ")
}

// origin of an http(s) address, "" for anything else.
func origin(raw string) string {
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" {
		return ""
	}
	return u.Scheme + "://" + u.Host
}

func contains(xs []string, x string) bool {
	for _, v := range xs {
		if v == x {
			return true
		}
	}
	return false
}

// MediaCSP is the policy of media files served by the API (/_media/).
const MediaCSP = "default-src 'none'; sandbox"

// APICSP is the policy of JSON answers: nothing may load or frame them.
const APICSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"

// SecurityHeaders sets a Content-Security-Policy on every response of the
// server, before the handler runs (audit A-008: the CSP belongs to the
// application, not to Caddy): page for everything outside /api/, APICSP for
// /api/. A handler may set a stricter one itself (/_media does). Errors
// written by Go (404, 405, 500 after a panic) carry it too, and so does
// X-Content-Type-Options.
func SecurityHeaders(h http.Handler, page string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := page
		switch {
		case r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/"):
			p = APICSP
		case strings.HasPrefix(r.URL.Path, "/_media/"):
			p = MediaCSP // files, and their errors, never run anything
		}
		w.Header().Set("Content-Security-Policy", p)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		h.ServeHTTP(w, r)
	})
}

// WithCSP sets the policy on every response of h (the site's pages and
// assets).
func WithCSP(h http.Handler, policy string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Security-Policy", policy)
		h.ServeHTTP(w, r)
	})
}
