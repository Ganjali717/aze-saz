package httpapi

import (
	"net/http"

	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

func (a *api) archive(w http.ResponseWriter, r *http.Request) {
	p, err := listParams(r, store.CollectionFields["archive"]...)
	if err != nil {
		fail(w, r, err)
		return
	}
	l, err := a.catalog.Archive(r.Context(), p)
	writeList(w, r, l, err)
}

func (a *api) archiveItem(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	d, err := a.catalog.ArchiveItem(r.Context(), r.PathValue("slug"))
	writeItem(w, r, d, err)
}
