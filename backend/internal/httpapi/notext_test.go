package httpapi

import (
	"net/http"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/memory"
)

// A published poem without a text is nowhere on the site (Ganjali 25.12):
// not in lists, counts, search, the sitemap, nor at its ashiq or its hava.
func TestPoemWithoutTextIsNowhere(t *testing.T) {
	d, err := seedLoad()
	if err != nil {
		t.Fatal(err)
	}
	author, tune := map[string]string{}, map[string]string{}
	for _, r := range d.Relations {
		switch {
		case r.Type == domain.RelAuthorOf && r.To.Kind == domain.KindPoem:
			author[r.To.ID] = r.From.ID
		case r.Type == domain.RelSungTo && r.From.Kind == domain.KindPoem:
			tune[r.From.ID] = r.To.ID
		}
	}
	at := -1
	for i, p := range d.Poems {
		if author[p.ID] != "" && tune[p.ID] != "" {
			at = i
		}
	}
	if at < 0 {
		t.Fatal("no sample poem has both an author and a hava")
	}
	poem := d.Poems[at]
	slug := func(id string) string {
		for _, a := range d.Ashiqs {
			if a.ID == id {
				return a.Slug
			}
		}
		for _, h := range d.Havas {
			if h.ID == id {
				return h.Slug
			}
		}
		t.Fatalf("no item %s", id)
		return ""
	}
	pages := []string{
		"/api/v1/poems?limit=50", "/sitemap.xml",
		"/api/v1/search?q=" + strings.ReplaceAll(poem.Title, " ", "+"),
		"/api/v1/ashiqs/" + slug(author[poem.ID]) + "/poems",
		"/api/v1/havas/" + slug(tune[poem.ID]) + "/poems",
	}
	api := func(d store.Dataset) http.Handler {
		return newTestAPIWith(t, d, func(o *Options) {
			o.Env, o.BaseURL = config.EnvProduction, "https://goycheashig.az"
			o.Catalog = service.NewCatalog(memory.New(d))
		})
	}
	mentions := func(h http.Handler) (at []string) {
		for _, p := range pages {
			if strings.Contains(get(h, p).Body.String(), poem.Slug) {
				at = append(at, p)
			}
		}
		return at
	}
	// The check itself: with its text the poem is on all of them.
	if with := mentions(api(d)); len(with) != len(pages) {
		t.Errorf("with its text it is only on %v", with)
	}
	d.Poems[at].Text = domain.PoemText{Variants: []domain.PoemVariant{}}
	h := api(d)
	if left := mentions(h); len(left) != 0 {
		t.Errorf("without a text it is still on %v", left)
	}
	if rec := get(h, "/api/v1/poems/"+poem.Slug); rec.Code != http.StatusNotFound {
		t.Errorf("its page: %d", rec.Code)
	}

	for i := range d.Poems {
		d.Poems[i].Text = domain.PoemText{Variants: []domain.PoemVariant{}}
	}
	h = api(d)
	if counts, _ := decode(t, get(h, "/api/v1/home"))["counts"].(map[string]any); counts == nil || counts["poems"] != 0.0 {
		t.Errorf("counts %v", counts)
	}
	if body := get(h, "/sitemap.xml").Body.String(); strings.Contains(body, "/seir/") {
		t.Error("the sitemap has pages of poems")
	}
}
