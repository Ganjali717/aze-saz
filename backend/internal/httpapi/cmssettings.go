package httpapi

import (
	"encoding/json"
	"net/http"
	"path"
	"strings"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
)

// Site settings, dashboard and the public /site document (M3 extended).

func (a *api) cmsSiteSettings(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	v, st, err := a.cms.SiteSettings(r.Context(), p)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"value": v, "updatedAt": st.UpdatedAt, "actorEmail": st.ActorEmail, "networks": cms.Networks})
}

func (a *api) cmsSetSiteSettings(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in cms.SiteSettings
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	v, err := a.cms.SetSiteSettings(r.Context(), p, in)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"value": v})
}

func (a *api) cmsDashboard(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	d, err := a.cms.Dashboard(r.Context(), p)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	out := map[string]any{"dashboard": d}
	if cms.Can(p.Role, cms.ActSEO) {
		if _, n, at, err := a.currentSitemap(r.Context(), false); err == nil {
			out["sitemap"] = sitemapStatus{URLs: n, BuiltAt: at, URL: a.opts.BaseURL + "/sitemap.xml"}
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (a *api) cmsBoard(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	q := r.URL.Query()
	b, err := a.cms.Board(r.Context(), p, q.Get("mine") == "1", q.Get("late") == "1")
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, b)
}

// site answers GET /site: contacts, socials, the active banner,
// maintenance mode and the other public settings documents.
func (a *api) site(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	doc, err := a.cms.Public(r.Context())
	if err != nil {
		fail(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", revalidate)
	writeJSON(w, http.StatusOK, doc)
}

// maintenanceClosed reports whether a site request gets the maintenance
// answer: pages only — not /cms, not files (/assets/…, /favicon.ico).
func (a *api) maintenanceClosed(r *http.Request) bool {
	p := r.URL.Path
	if p == "/cms" || strings.HasPrefix(p, "/cms/") || strings.HasPrefix(p, "/assets/") || strings.Contains(path.Base(p), ".") {
		return false
	}
	on, _ := a.cms.Maintenance(r.Context())
	return on
}

// statusWriter answers with another status than the wrapped handler chose
// (the SPA page as 503 during maintenance).
type statusWriter struct {
	http.ResponseWriter
	status int
	sent   bool
}

func (s *statusWriter) WriteHeader(int) {
	if !s.sent {
		s.sent = true
		s.ResponseWriter.WriteHeader(s.status)
	}
}

// Write sends the status first: a handler that never calls WriteHeader
// would otherwise answer 200.
func (s *statusWriter) Write(b []byte) (int, error) {
	s.WriteHeader(0)
	return s.ResponseWriter.Write(b)
}

// cmsDoc and cmsSetDoc serve the settings documents (menu, footer, topbar).
func (a *api) cmsDoc(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	st, err := a.cms.Doc(r.Context(), p, r.PathValue("key"))
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, st)
}

func (a *api) cmsSetDoc(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var raw json.RawMessage
	if err := decodeStrict(r, &raw); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	st, err := a.cms.SetDoc(r.Context(), p, r.PathValue("key"), raw)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, st)
}
