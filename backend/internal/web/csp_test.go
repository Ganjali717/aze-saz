package web

import (
	"strings"
	"testing"
)

// EM 2026-12-22: YouTube embeds only from youtube-nocookie, thumbnails from
// i.ytimg.com; scripts only from the site (and Turnstile); media origins
// from config, by origin only.
func TestCSP(t *testing.T) {
	p := CSP("https://media.example.org/goyce-public/", "https://media.example.org/x", "", "javascript:alert(1)")
	dir := map[string]string{}
	for _, d := range strings.Split(p, "; ") {
		k, v, _ := strings.Cut(d, " ")
		dir[k] = v
	}
	want := map[string]string{
		"frame-src":   "https://www.youtube-nocookie.com https://challenges.cloudflare.com",
		"img-src":     "'self' data: blob: https://i.ytimg.com https://media.example.org",
		"media-src":   "'self' blob: https://media.example.org",
		"script-src":  "'self' https://challenges.cloudflare.com",
		"object-src":  "'none'",
		"default-src": "'self'",
	}
	for k, v := range want {
		if dir[k] != v {
			t.Errorf("%s = %q, want %q", k, dir[k], v)
		}
	}
	if strings.Contains(p, "youtube.com ") || strings.Contains(dir["script-src"], "unsafe") || strings.Contains(p, "javascript") {
		t.Fatalf("policy too wide: %s", p)
	}
}
