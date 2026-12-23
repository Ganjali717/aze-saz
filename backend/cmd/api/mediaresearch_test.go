package main

import (
	"strings"
	"testing"
)

func TestResearchImageKey(t *testing.T) {
	a := researchImageKey("https://upload.wikimedia.org/a.jpg")
	if a != researchImageKey("https://upload.wikimedia.org/a.jpg") || a == researchImageKey("https://upload.wikimedia.org/b.jpg") ||
		!strings.HasPrefix(a, "research/images/") || !strings.HasSuffix(a, ".webp") || a != strings.ToLower(a) {
		t.Fatalf("key %q", a)
	}
}

func TestCommonsHostOnly(t *testing.T) {
	for raw, want := range map[string]bool{
		"https://upload.wikimedia.org/wikipedia/commons/x.jpg": true,
		"http://upload.wikimedia.org/x.jpg":                    false,
		"https://upload.wikimedia.org.evil.example/x.jpg":      false,
		"https://example.org/x.jpg":                            false,
		"file:///etc/passwd":                                   false,
	} {
		if commonsHost(raw) != want {
			t.Errorf("%s: want %v", raw, want)
		}
	}
}
