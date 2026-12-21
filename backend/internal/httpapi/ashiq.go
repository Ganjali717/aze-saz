package httpapi

import (
	"net/http"

	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

func (a *api) ashiqs(w http.ResponseWriter, r *http.Request) {
	p, err := listParams(r, store.CollectionFields["ashiq"]...)
	if err != nil {
		fail(w, r, err)
		return
	}
	l, err := a.catalog.Ashiqs(r.Context(), p)
	writeList(w, r, l, err)
}

func (a *api) ashiq(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	d, err := a.catalog.Ashiq(r.Context(), r.PathValue("slug"))
	writeItem(w, r, d, err)
}

func (a *api) ashiqPoems(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	items, err := a.catalog.AshiqPoems(r.Context(), r.PathValue("slug"))
	writeItems(w, r, items, err)
}

func (a *api) ashiqHavas(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	items, err := a.catalog.AshiqHavas(r.Context(), r.PathValue("slug"))
	writeItems(w, r, items, err)
}

func (a *api) ashiqMedia(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	items, err := a.catalog.AshiqMedia(r.Context(), r.PathValue("slug"))
	writeItems(w, r, items, err)
}

func (a *api) ashiqPublications(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	items, err := a.catalog.AshiqPublications(r.Context(), r.PathValue("slug"))
	writeItems(w, r, items, err)
}

func (a *api) ashiqSources(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	items, err := a.catalog.AshiqSources(r.Context(), r.PathValue("slug"))
	writeItems(w, r, items, err)
}

func (a *api) lineage(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	l, err := a.catalog.Lineage(r.Context())
	writeItem(w, r, l, err)
}
