package media

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestParseYouTube(t *testing.T) {
	ok := map[string][2]any{
		"https://www.youtube.com/watch?v=dQw4w9WgXcQ":            {"dQw4w9WgXcQ", 0},
		"https://youtube.com/watch?v=dQw4w9WgXcQ&t=90":           {"dQw4w9WgXcQ", 90},
		"https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s":      {"dQw4w9WgXcQ", 90},
		"https://youtu.be/dQw4w9WgXcQ?t=42":                      {"dQw4w9WgXcQ", 42},
		"https://www.youtube.com/shorts/dQw4w9WgXcQ":             {"dQw4w9WgXcQ", 0},
		"https://music.youtube.com/watch?v=dQw4w9WgXcQ&start=5":  {"dQw4w9WgXcQ", 5},
		" https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1 ": {"dQw4w9WgXcQ", 0},
	}
	for in, want := range ok {
		id, start, err := ParseYouTube(in)
		if err != nil || id != want[0] || start != want[1] {
			t.Errorf("%q → %q %d %v", in, id, start, err)
		}
	}
	for _, bad := range []string{
		"", "dQw4w9WgXcQ", "https://evil.example/watch?v=dQw4w9WgXcQ",
		"https://www.youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
		"https://user@www.youtube.com/watch?v=dQw4w9WgXcQ", "javascript:alert(1)",
		"https://www.youtube.com/watch?v=short", "https://youtu.be/dQw4w9WgXcQ/../x",
		"https://www.youtube.com/embed/dQw4w9WgXcQ", "ftp://youtu.be/dQw4w9WgXcQ",
	} {
		if _, _, err := ParseYouTube(bad); !errors.Is(err, ErrNotYouTube) {
			t.Errorf("%q accepted", bad)
		}
	}
}

func TestOEmbed(t *testing.T) {
	var lastURL string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		lastURL = r.URL.String()
		switch r.URL.Query().Get("url") {
		case "https://www.youtube.com/watch?v=aaaaaaaaaaa":
			_, _ = w.Write([]byte(`{"title":"Göyçə gülü","author_name":"Aşıq kanalı"}`))
		case "https://www.youtube.com/watch?v=bbbbbbbbbbb":
			http.NotFound(w, r)
		case "https://www.youtube.com/watch?v=ccccccccccc":
			http.Redirect(w, r, "http://169.254.169.254/", http.StatusFound)
		default:
			w.WriteHeader(http.StatusUnauthorized)
		}
	}))
	defer srv.Close()
	o := NewOEmbed()
	o.Base = srv.URL
	ctx := context.Background()
	m, err := o.Lookup(ctx, "aaaaaaaaaaa")
	if err != nil || m.Title != "Göyçə gülü" || m.Channel != "Aşıq kanalı" {
		t.Fatalf("%+v %v (%s)", m, err, lastURL)
	}
	if _, err := o.Lookup(ctx, "bbbbbbbbbbb"); !errors.Is(err, ErrYouTubeUnavailable) {
		t.Fatalf("404: %v", err)
	}
	if _, err := o.Lookup(ctx, "ddddddddddd"); !errors.Is(err, ErrYouTubeUnavailable) {
		t.Fatalf("401: %v", err)
	}
	if _, err := o.Lookup(ctx, "ccccccccccc"); err == nil {
		t.Fatal("redirect followed")
	}
	if _, err := o.Lookup(ctx, "../../etc/x"); !errors.Is(err, ErrNotYouTube) {
		t.Fatal("bad id sent")
	}
	if NewOEmbed().Client.Timeout != 5*time.Second {
		t.Fatal("timeout must be 5 s")
	}
}
