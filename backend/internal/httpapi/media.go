package httpapi

import (
	"net/http"

	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

func (a *api) media(w http.ResponseWriter, r *http.Request) {
	p, err := listParams(r, store.CollectionFields["media"]...)
	if err != nil {
		fail(w, r, err)
		return
	}
	l, err := a.catalog.Media(r.Context(), p)
	writeList(w, r, l, err)
}

func (a *api) mediaItem(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	d, err := a.catalog.MediaItem(r.Context(), r.PathValue("slug"))
	writeItem(w, r, d, err)
}

func (a *api) notations(w http.ResponseWriter, r *http.Request) {
	p, err := listParams(r, store.CollectionFields["notation"]...)
	if err != nil {
		fail(w, r, err)
		return
	}
	l, err := a.catalog.Notations(r.Context(), p)
	writeList(w, r, l, err)
}
