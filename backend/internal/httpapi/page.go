package httpapi

import "net/http"

// page serves the Göyçə and Haqqında text pages.
func (a *api) page(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	d, err := a.catalog.Page(r.Context(), r.PathValue("slug"))
	writeItem(w, r, d, err)
}
