package httpapi

import (
	"net/http"

	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

func (a *api) havas(w http.ResponseWriter, r *http.Request) {
	p, err := listParams(r, store.CollectionFields["hava"]...)
	if err != nil {
		fail(w, r, err)
		return
	}
	l, err := a.catalog.Havas(r.Context(), p)
	writeList(w, r, l, err)
}

func (a *api) hava(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	d, err := a.catalog.Hava(r.Context(), r.PathValue("slug"))
	writeItem(w, r, d, err)
}

func (a *api) havaRecordings(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	items, err := a.catalog.HavaRecordings(r.Context(), r.PathValue("slug"))
	writeItems(w, r, items, err)
}

func (a *api) havaNotations(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	items, err := a.catalog.HavaNotations(r.Context(), r.PathValue("slug"))
	writeItems(w, r, items, err)
}

func (a *api) havaPoems(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	items, err := a.catalog.HavaPoems(r.Context(), r.PathValue("slug"))
	writeItems(w, r, items, err)
}

func (a *api) havaPublications(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	items, err := a.catalog.HavaPublications(r.Context(), r.PathValue("slug"))
	writeItems(w, r, items, err)
}

func (a *api) havaSources(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	items, err := a.catalog.HavaSources(r.Context(), r.PathValue("slug"))
	writeItems(w, r, items, err)
}
