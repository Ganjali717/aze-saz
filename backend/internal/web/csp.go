package web

import (
	"net/http"
	"net/url"
	"strings"
)

// Third-party origins the site may use, each for one reason:
//   - YouTube media (EM 2026-12-22): the embed is youtube-nocookie and loads
//     only after a click; thumbnails come from i.ytimg.com.
//   - Cloudflare Turnstile on the public forms: script, frame and its calls.
const (
	youtubeEmbed  = "https://www.youtube-nocookie.com"
	youtubeThumbs = "https://i.ytimg.com"
	turnstile     = "https://challenges.cloudflare.com"
)

// CSP is the Content-Security-Policy of the site's pages. mediaBases are the
// media URL prefixes (MEDIA_PUBLIC_BASE, MEDIA_SIGNED_BASE); only their
// origins are used. style-src keeps 'unsafe-inline' until the nonce work
// (plan item 5); scripts are 'self' only.
func CSP(mediaBases ...string) string {
	var media []string
	for _, b := range mediaBases {
		if u, err := url.Parse(b); err == nil && (u.Scheme == "https" || u.Scheme == "http") && u.Host != "" {
			o := u.Scheme + "://" + u.Host
			if !contains(media, o) {
				media = append(media, o)
			}
		}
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
		"img-src 'self' data: blob: " + youtubeThumbs + m,
		"media-src 'self' blob:" + m,
		"connect-src 'self' " + turnstile + m,
		"font-src 'self'",
		"frame-src " + youtubeEmbed + " " + turnstile,
		"worker-src 'self' blob:",
		"manifest-src 'self'",
	}, "; ")
}

func contains(xs []string, x string) bool {
	for _, v := range xs {
		if v == x {
			return true
		}
	}
	return false
}

// WithCSP sets the policy on every response of h (the site's pages and
// assets).
func WithCSP(h http.Handler, policy string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Security-Policy", policy)
		h.ServeHTTP(w, r)
	})
}
