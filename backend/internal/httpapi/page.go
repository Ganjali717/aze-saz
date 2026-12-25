package httpapi

import (
	"errors"
	"net/http"

	"github.com/Ganjali717/aze-saz/backend/internal/service"
)

// page serves the Göyçə and Haqqında text pages.
func (a *api) page(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	d, err := a.catalog.Page(r.Context(), r.PathValue("slug"))
	// A page of the menu whose text is not written yet is no error: a 404
	// stood in the console of every visitor (QA #241).
	if errors.Is(err, service.ErrNotFound) && service.SitePage(r.PathValue("slug")) {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	writeItem(w, r, d, err)
}
