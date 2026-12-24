package httpapi

import (
	"net/http"
	"strconv"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
)

// Redirect manager and sitemap (M3 extended).

func (a *api) cmsRedirects(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	pg, ok := a.paging(w, r)
	if !ok {
		return
	}
	page, err := a.cms.Redirects(r.Context(), p, pg)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, page)
}

func (a *api) cmsAddRedirect(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		From string  `json:"from"`
		To   string  `json:"to"`
		Note *string `json:"note"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	out, err := a.cms.AddRedirect(r.Context(), p, cms.Redirect{From: in.From, To: in.To, Note: in.Note})
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (a *api) cmsDeleteRedirect(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		a.cmsFail(w, r, cms.ErrNotFound)
		return
	}
	if err := a.cms.DeleteRedirect(r.Context(), p, id); err != nil {
		a.cmsFail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type sitemapStatus struct {
	URLs    int       `json:"urls"`
	BuiltAt time.Time `json:"builtAt"`
	URL     string    `json:"url"`
	// Auto are pages whose description the site makes itself.
	Auto int `json:"auto"`
}

func (a *api) cmsSitemap(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	a.sitemapAnswer(w, r, p, false)
}

func (a *api) cmsRebuildSitemap(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	a.sitemapAnswer(w, r, p, true)
}

func (a *api) sitemapAnswer(w http.ResponseWriter, r *http.Request, p cms.Principal, force bool) {
	if err := cms.Require(p, cms.ActSEO); err != nil {
		a.cmsFail(w, r, err)
		return
	}
	_, n, at, err := a.currentSitemap(r.Context(), force)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	if force {
		if err := a.cms.Audit(r.Context(), p, "sitemap_rebuilt", map[string]any{"urls": n}); err != nil {
			a.cmsFail(w, r, err)
			return
		}
	}
	auto, err := a.cms.AutoDescribed(r.Context())
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, sitemapStatus{URLs: n, BuiltAt: at, URL: a.opts.BaseURL + "/sitemap.xml", Auto: auto})
}
