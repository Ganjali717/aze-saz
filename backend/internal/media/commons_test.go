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
    "url":"https://upload.wikimedia.org/wikipedia/commons/4/44/Flag_of_Ak_Koyunlu.svg","mime":"image/svg+xml",
    "extmetadata":{"LicenseShortName":{"value":"Public domain","source":"commons-desc-page","hidden":""},"License":{"value":"pd","source":"commons-templates","hidden":""}}}]},
  {"pageid":20679601,"ns":6,"title":"File:Khachkars.jpg","imagerepository":"local","imageinfo":[{
    "thumburl":"https://thumb.wikimedia.org/wikipedia/commons/thumb/d/dd/Khachkars.jpg/1920px-Khachkars.jpg",
    "url":"https://upload.wikimedia.org/wikipedia/commons/d/dd/Khachkars.jpg","mime":"image/jpeg","extmetadata":[]}]}]}}`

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
		if q.Get("prop") != "imageinfo" || q.Get("iiprop") != "url|mime|extmetadata" || q.Get("iiurlwidth") != "1920" ||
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
	if !got["Flag_of_Ak_Koyunlu.svg"].Free() || got["khachkars.jpg"].Free() {
		t.Errorf("licences %+v", got) // no licence fields: not free
	}
	if src, err := got["Flag_of_Ak_Koyunlu.svg"].Source(); err != nil || !strings.Contains(src, "1920px-Flag_of_Ak_Koyunlu.svg.png") {
		t.Errorf("svg source %q %v", src, err)
	}
	if src, err := got["khachkars.jpg"].Source(); err != nil || !strings.Contains(src, "1920px-Khachkars.jpg") {
		t.Errorf("jpg source %q %v", src, err)
	}
}

func TestCommonsFree(t *testing.T) {
	for l, want := range map[string]bool{
		"pd": true, "PD": true, "Public domain": true, "pd-old-70": true, "cc0": true, "cc-by-2.0": true, "CC BY-SA 3.0": true, "cc-by-sa-3.0-pl": true,
		"": false, "cc-by-nc-4.0": false, "cc-by-nc-nd-3.0": false, "CC BY-ND 4.0": false, "gfdl": false, "fair use": false, "copyrighted": false,
	} {
		if got := (CommonsImage{License: l}).Free(); got != want {
			t.Errorf("%q: %v", l, got)
		}
	}
	if (CommonsImage{License: "pd", NonFree: true}).Free() {
		t.Error("marked non-free, taken as free")
	}
}

func TestWikimediaHosts(t *testing.T) {
	if c := NewCommons(); c.api != "https://commons.wikimedia.org/w/api.php" || c.Base != "" {
		t.Errorf("commons %q", c.api)
	}
	if c := NewAzWikipedia(); c.api != "https://az.wikipedia.org/w/api.php" || c.Base != "" {
		t.Errorf("az.wikipedia %q", c.api)
	}
}

// A real answer of az.wikipedia.org (23.12.2026): "File:" comes back as
// "Fayl:", and a PD file is marked Copyrighted.
func TestAzWikipediaAnswer(t *testing.T) {
	c := commonsServer(t, func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"query":{"normalized":[{"fromencoded":false,"from":"File:Aşıq İdris.png","to":"Fayl:Aşıq İdris.png"}],
			"pages":[{"pageid":180966,"ns":6,"title":"Fayl:Aşıq İdris.png","imagerepository":"local","imageinfo":[{
			"thumburl":"https://upload.wikimedia.org/wikipedia/az/8/82/x.png","url":"https://upload.wikimedia.org/wikipedia/az/8/82/x.png","mime":"image/png",
			"extmetadata":{"LicenseShortName":{"value":"PD"},"Copyrighted":{"value":"True"},"License":{"value":"pd"}}}]}]}}`))
	})
	got, err := c.Images(context.Background(), []string{"Aşıq İdris.png"})
	if err != nil || !got["Aşıq İdris.png"].Free() || got["Aşıq İdris.png"].URL == "" {
		t.Fatalf("%+v %v", got, err)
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
