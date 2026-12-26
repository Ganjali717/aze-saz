package httpapi

import (
	"encoding/xml"
	"net/http"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
)

func TestRobotsIndexesOnlyProduction(t *testing.T) {
	for _, tc := range []struct {
		env   config.Env
		allow bool
	}{
		{config.EnvProduction, true},
		{config.EnvStaging, false},
		{config.EnvDevelopment, false},
	} {
		h := newTestAPI(t, func(o *Options) { o.Env = tc.env; o.BaseURL = "https://goycheashig.az" })
		rec := get(h, "/robots.txt")
		if rec.Code != http.StatusOK {
			t.Fatalf("%s: status %d", tc.env, rec.Code)
		}
		body := rec.Body.String()
		hasSitemap := strings.Contains(body, "Sitemap: https://goycheashig.az/sitemap.xml")
		blocksAll := strings.Contains(body, "Disallow: /\n")
		if tc.allow && (!hasSitemap || blocksAll) {
			t.Errorf("%s: robots.txt should allow indexing:\n%s", tc.env, body)
		}
		if !tc.allow && (hasSitemap || !blocksAll) {
			t.Errorf("%s: robots.txt must disallow everything:\n%s", tc.env, body)
		}
	}
}

func TestSitemapListsPublicPagesOnBaseURL(t *testing.T) {
	h := newTestAPI(t, func(o *Options) { o.Env = config.EnvProduction; o.BaseURL = "https://goycheashig.az" })
	rec := get(h, "/sitemap.xml")
	if rec.Code != http.StatusOK || !strings.HasPrefix(rec.Header().Get("Content-Type"), "application/xml") {
		t.Fatalf("status %d, type %q", rec.Code, rec.Header().Get("Content-Type"))
	}
	var set struct {
		URLs []struct {
			Loc string `xml:"loc"`
		} `xml:"url"`
	}
	if err := xml.Unmarshal(rec.Body.Bytes(), &set); err != nil {
		t.Fatal(err)
	}
	locs := map[string]bool{}
	for _, u := range set.URLs {
		if !strings.HasPrefix(u.Loc, "https://goycheashig.az/") {
			t.Errorf("loc %q is not on BASE_URL", u.Loc)
		}
		locs[u.Loc] = true
	}
	for _, want := range []string{
		"https://goycheashig.az/",
		"https://goycheashig.az/ashiq/numune-asiq-1",
		"https://goycheashig.az/hava/goyce-gulu",
		"https://goycheashig.az/haqqinda/redaksiya",
		"https://goycheashig.az/goyce/umumi",
		"https://goycheashig.az/goyce/muhit",
		"https://goycheashig.az/goyce/meclisler",
		"https://goycheashig.az/haqqinda/elaqe",
		"https://goycheashig.az/haqqinda/huquq",
		"https://goycheashig.az/goyce/xerite",
		"https://goycheashig.az/yer/kend-a",
	} {
		if !locs[want] {
			t.Errorf("sitemap misses %s", want)
		}
	}
	for loc := range locs {
		if strings.Contains(loc, "/redaksiya") && !strings.Contains(loc, "/haqqinda/") {
			t.Errorf("sitemap must not list %s", loc)
		}
	}
}

// Each page is in the sitemap once in every language, with links to the others.
func TestSitemapLanguages(t *testing.T) {
	const site = "https://goycheashig.az"
	h := newTestAPI(t, func(o *Options) { o.Env = config.EnvProduction; o.BaseURL = site })
	var set struct {
		URLs []struct {
			Loc   string `xml:"loc"`
			Links []struct {
				Rel  string `xml:"rel,attr"`
				Lang string `xml:"hreflang,attr"`
				Href string `xml:"href,attr"`
			} `xml:"http://www.w3.org/1999/xhtml link"`
		} `xml:"url"`
	}
	if err := xml.Unmarshal(get(h, "/sitemap.xml").Body.Bytes(), &set); err != nil {
		t.Fatal(err)
	}
	links := map[string]string{}
	for _, u := range set.URLs {
		if links[u.Loc] != "" {
			t.Errorf("%s twice", u.Loc)
		}
		for _, l := range u.Links {
			links[u.Loc] += l.Rel + " " + l.Lang + " " + strings.TrimPrefix(l.Href, site) + "; "
		}
	}
	const want = "alternate az /hava/goyce-gulu; alternate en /en/hava/goyce-gulu; alternate ru /ru/hava/goyce-gulu; alternate x-default /hava/goyce-gulu; "
	for _, p := range []string{"/hava/goyce-gulu", "/en/hava/goyce-gulu", "/ru/hava/goyce-gulu"} {
		if links[site+p] != want {
			t.Errorf("%s: %s", p, links[site+p])
		}
	}
	if links[site+"/ru"] == "" || links[site+"/"] == "" || links[site+"/ru/"] != "" {
		t.Error("the home page")
	}
}
