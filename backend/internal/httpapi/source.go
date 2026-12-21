package httpapi

import "net/http"

// source serves the source modal.
func (a *api) source(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	d, err := a.catalog.Source(r.Context(), r.PathValue("id"))
	writeItem(w, r, d, err)
}
