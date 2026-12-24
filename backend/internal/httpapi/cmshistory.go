package httpapi

import (
	"net/http"
	"strconv"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// Versions and trash (M3 extended).

func versionN(r *http.Request) (int, bool) {
	n, err := strconv.Atoi(r.PathValue("n"))
	return n, err == nil && n > 0
}

func (a *api) cmsVersions(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	vs, err := a.cms.Versions(r.Context(), p, domain.Kind(r.PathValue("kind")), r.PathValue("id"))
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": vs})
}

func (a *api) cmsVersion(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	n, ok := versionN(r)
	if !ok {
		a.cmsFail(w, r, cms.ErrNotFound)
		return
	}
	v, err := a.cms.Version(r.Context(), p, domain.Kind(r.PathValue("kind")), r.PathValue("id"), n)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func (a *api) cmsRestoreVersion(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	n, ok := versionN(r)
	if !ok {
		a.cmsFail(w, r, cms.ErrNotFound)
		return
	}
	doc, err := a.cms.RestoreVersion(r.Context(), p, domain.Kind(r.PathValue("kind")), r.PathValue("id"), n)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, doc)
}

func (a *api) cmsTrash(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	pg, ok := a.paging(w, r)
	if !ok {
		return
	}
	page, err := a.cms.Trash(r.Context(), p, pg)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, page)
}

func (a *api) cmsRestoreTrash(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	doc, err := a.cms.RestoreTrash(r.Context(), p, domain.Kind(r.PathValue("kind")), r.PathValue("id"))
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, doc)
}

func (a *api) cmsPurge(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	if err := a.cms.PurgeTrash(r.Context(), p, domain.Kind(r.PathValue("kind")), r.PathValue("id")); err != nil {
		a.cmsFail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
