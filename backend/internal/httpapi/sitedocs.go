package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strconv"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
)

// The site builder: pages of blocks, the theme and the menus.

func docKey(r *http.Request) string {
	k, err := url.PathUnescape(r.PathValue("key"))
	if err != nil {
		return ""
	}
	return k
}

func (a *api) cmsSiteDocs(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	list, err := a.cms.ListSiteDocs(r.Context(), p)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": list})
}

func (a *api) cmsSiteDoc(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	d, versions, err := a.cms.GetSiteDoc(r.Context(), p, docKey(r))
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"doc": d, "versions": versions})
}

type siteDocBody struct {
	Value json.RawMessage `json:"value"`
	Rev   int64           `json:"rev"`
}

func (a *api) siteBody(w http.ResponseWriter, r *http.Request) (siteDocBody, bool) {
	var in siteDocBody
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return in, false
	}
	return in, true
}

func (a *api) cmsSaveSiteDraft(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	in, ok := a.siteBody(w, r)
	if !ok {
		return
	}
	rev, err := a.cms.SaveSiteDraft(r.Context(), p, docKey(r), in.Value, in.Rev)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"rev": rev})
}

func (a *api) cmsPublishSite(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	in, ok := a.siteBody(w, r)
	if !ok {
		return
	}
	n, err := a.cms.PublishSiteDoc(r.Context(), p, docKey(r), in.Rev)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"version": n})
}

func (a *api) cmsRestoreSite(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	in, ok := a.siteBody(w, r)
	if !ok {
		return
	}
	v, _ := strconv.Atoi(r.PathValue("n"))
	n, err := a.cms.RestoreSiteVersion(r.Context(), p, docKey(r), v, in.Rev)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"version": n})
}

func (a *api) cmsResetSite(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	in, ok := a.siteBody(w, r)
	if !ok {
		return
	}
	a.cmsDone(w, r, a.cms.ResetSiteDoc(r.Context(), p, docKey(r), in.Rev))
}

func (a *api) cmsDropSiteDraft(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	a.cmsDone(w, r, a.cms.DropSiteDraft(r.Context(), p, docKey(r)))
}

func (a *api) cmsDeleteSitePage(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	a.cmsDone(w, r, a.cms.DeleteSitePage(r.Context(), p, docKey(r)))
}

// cmsPreviewSite resolves the page being built, as visitors would get it.
func (a *api) cmsPreviewSite(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	in, ok := a.siteBody(w, r)
	if !ok {
		return
	}
	d, err := a.cms.PreviewPage(r.Context(), p, docKey(r), in.Value)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	v, err := a.resolvePage(r.Context(), d)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func (a *api) cmsThemeRules(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	if err := cms.Require(p, cms.ActSettings); err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"colors": cms.ThemeColors, "fonts": cms.ThemeFontStacks, "pairs": cms.ThemePairs})
}

// pageView is a page with what its blocks show.
type pageView struct {
	cms.PageDoc
	// Data holds the cards, media and poems of a block by its id.
	Data map[string]blockData `json:"data"`
}

type blockData struct {
	Items []any               `json:"items,omitempty"`
	Media []service.MediaCard `json:"media,omitempty"`
	Poems []any               `json:"poems,omitempty"`
	service.RichView
}

func (a *api) resolvePage(ctx context.Context, d cms.PageDoc) (pageView, error) {
	v := pageView{PageDoc: d, Data: map[string]blockData{}}
	v.Blocks = []cms.Block{}
	for _, b := range d.Blocks {
		if b.Hidden {
			continue // nothing of a hidden block leaves the server
		}
		v.Blocks = append(v.Blocks, b)
		var x blockData
		var err error
		switch b.Type {
		case "home-hero":
			if len(b.Items) > 0 {
				x.Items, err = a.catalog.Cards(ctx, domain.KindHava, b.Items, 0, false)
			}
		case "featured":
			x.Items, err = a.catalog.Cards(ctx, b.Kind, b.Items, 0, false)
		case "list":
			x.Items, err = a.catalog.Cards(ctx, b.Kind, nil, b.Limit, b.Sort == "title")
		case "news":
			x.Items, err = a.catalog.Cards(ctx, domain.KindNews, nil, b.Limit, true)
		case "line":
			var ids []string
			for _, l := range b.Lines {
				ids = append(ids, l.PoemID)
			}
			x.Poems, err = a.catalog.Cards(ctx, domain.KindPoem, ids, 0, false)
		case "text":
			// The media and sources of every language of the text.
			docs := domain.RichDocs{}
			for lang, raw := range b.Rich {
				docs[lang] = raw
			}
			x.RichView, err = a.catalog.RichParts(ctx, docs)
			x.Rich = nil // it is in the block already
		}
		if err == nil && len(b.Media) > 0 {
			x.Media, err = a.catalog.MediaCards(ctx, b.Media)
		}
		if err != nil {
			return v, err
		}
		v.Data[b.ID] = x
	}
	return v, nil
}

// revalidate: the owner publishes and looks at the site at once, so the
// browser asks each time; an unchanged answer is a 304 without a body.
const revalidate = "public, no-cache"

// sitePage answers GET /site/page?key=ashiqs: the published blocks of a page.
func (a *api) sitePage(w http.ResponseWriter, r *http.Request) {
	p, err := params(r, "key")
	if err != nil {
		fail(w, r, err)
		return
	}
	d, err := a.cms.PublicPage(r.Context(), "page:"+p["key"])
	if errors.Is(err, cms.ErrNotFound) {
		err = service.ErrNotFound
	}
	if err != nil {
		fail(w, r, err)
		return
	}
	v, err := a.resolvePage(r.Context(), d)
	if err == nil {
		w.Header().Set("Cache-Control", revalidate)
	}
	writeItem(w, r, v, err)
}

// themeCSS answers /theme.css; the page head links it only when a theme is
// published.
func (a *api) themeCSS(w http.ResponseWriter, r *http.Request) {
	css, _, err := a.cms.PublicTheme(r.Context())
	if err != nil {
		fail(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "text/css; charset=utf-8")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	// The link carries the version: a new theme has a new address.
	w.Header().Set("Cache-Control", "public, max-age=86400")
	_, _ = w.Write([]byte(css))
}
