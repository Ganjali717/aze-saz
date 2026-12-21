package httpapi

import (
	"net/http"

	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

func (a *api) poems(w http.ResponseWriter, r *http.Request) {
	p, err := listParams(r, store.CollectionFields["poem"]...)
	if err != nil {
		fail(w, r, err)
		return
	}
	l, err := a.catalog.Poems(r.Context(), p)
	writeList(w, r, l, err)
}

func (a *api) poem(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	d, err := a.catalog.Poem(r.Context(), r.PathValue("slug"))
	writeItem(w, r, d, err)
}
