package media

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// Shapes copied from a real answer of commons.wikimedia.org (23.12.2026).
const commonsAnswer = `{"batchcomplete":true,"query":{
 "normalized":[{"fromencoded":false,"from":"File:khachkars.jpg","to":"File:Khachkars.jpg"}],
 "pages":[
  {"ns":6,"title":"File:Aşıq İdris.png","missing":true,"imagerepository":""},
  {"pageid":3850424,"ns":6,"title":"File:Flag of Ak Koyunlu.svg","imagerepository":"local","imageinfo":[{
    "thumburl":"https://thumb.wikimedia.org/wikipedia/commons/thumb/4/44/Flag_of_Ak_Koyunlu.svg/1920px-Flag_of_Ak_Koyunlu.svg.png?utm_source=commons.wikimedia.org",
    "url":"https://upload.wikimedia.org/wikipedia/commons/4/44/Flag_of_Ak_Koyunlu.svg","mime":"image/svg+xml"}]},
  {"pageid":20679601,"ns":6,"title":"File:Khachkars.jpg","imagerepository":"local","imageinfo":[{
    "thumburl":"https://thumb.wikimedia.org/wikipedia/commons/thumb/d/dd/Khachkars.jpg/1920px-Khachkars.jpg",
    "url":"https://upload.wikimedia.org/wikipedia/commons/d/dd/Khachkars.jpg","mime":"image/jpeg"}]}]}}`

func commonsServer(t *testing.T, h http.HandlerFunc) *Commons {
	t.Helper()
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	c := NewCommons()
	c.Base, c.RetryWait = srv.URL, time.Millisecond
	return c
}

func TestCommonsImages(t *testing.T) {
	calls := 0
	c := commonsServer(t, func(w http.ResponseWriter, r *http.Request) {
		calls++
		if calls == 1 { // asked too fast: the client waits and asks again
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		q := r.URL.Query()
		if q.Get("prop") != "imageinfo" || q.Get("iiprop") != "url|mime" || q.Get("iiurlwidth") != "1920" ||
			q.Get("titles") != "File:Aşıq İdris.png|File:Flag of Ak Koyunlu.svg|File:khachkars.jpg" {
			t.Errorf("query %v", q)
		}
		if !strings.Contains(r.UserAgent(), "GoycePortal") {
			t.Errorf("user agent %q", r.UserAgent())
		}
		_, _ = w.Write([]byte(commonsAnswer))
	})
	got, err := c.Images(context.Background(), []string{"Aşıq İdris.png", "Flag_of_Ak_Koyunlu.svg", "khachkars.jpg"})
	if err != nil || calls != 2 {
		t.Fatalf("%v, %d calls", err, calls)
	}
	if len(got) != 2 {
		t.Fatalf("a missing file must be left out: %v", got)
	}
	if src, err := got["Flag_of_Ak_Koyunlu.svg"].Source(); err != nil || !strings.Contains(src, "1920px-Flag_of_Ak_Koyunlu.svg.png") {
		t.Errorf("svg source %q %v", src, err)
	}
	if src, err := got["khachkars.jpg"].Source(); err != nil || !strings.Contains(src, "1920px-Khachkars.jpg") {
		t.Errorf("jpg source %q %v", src, err)
	}
}

func TestCommonsSource(t *testing.T) {
	for _, thumb := range []string{"", "https://upload.wikimedia.org/a.svg"} {
		if _, err := (CommonsImage{URL: "https://upload.wikimedia.org/a.svg", ThumbURL: thumb, MIME: "image/svg+xml"}).Source(); !errors.Is(err, ErrNoRender) {
			t.Errorf("thumb %q: %v", thumb, err)
		}
	}
	if src, _ := (CommonsImage{URL: "https://upload.wikimedia.org/a.jpg", MIME: "image/jpeg"}).Source(); src != "https://upload.wikimedia.org/a.jpg" {
		t.Errorf("no thumb: %q", src)
	}
}

func TestCommonsErrors(t *testing.T) {
	ctx := context.Background()
	for name, h := range map[string]http.HandlerFunc{
		"http 500":   func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(500) },
		"always 429": func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(429) },
		"api error":  func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(`{"error":{"code":"maxlag"}}`)) },
		"not json":   func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("<html>")) },
		"empty":      func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("{}")) },
		"redirect": func(w http.ResponseWriter, r *http.Request) {
			http.Redirect(w, r, "https://example.org/", http.StatusFound)
		},
	} {
		if _, err := commonsServer(t, h).Images(ctx, []string{"A.jpg"}); err == nil {
			t.Errorf("%s: no error", name)
		}
	}
	c := NewCommons()
	for _, bad := range [][]string{{"A.jpg|File:B.jpg"}, {" "}, make([]string, 51)} {
		if _, err := c.Images(ctx, bad); err == nil {
			t.Errorf("%v accepted", bad)
		}
	}
}
