package httpapi

import (
	"net/http"

	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

func (a *api) lessons(w http.ResponseWriter, r *http.Request) {
	p, err := listParams(r, store.CollectionFields["lesson"]...)
	if err != nil {
		fail(w, r, err)
		return
	}
	l, err := a.catalog.Lessons(r.Context(), p)
	writeList(w, r, l, err)
}

func (a *api) lesson(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	d, err := a.catalog.Lesson(r.Context(), r.PathValue("slug"))
	writeItem(w, r, d, err)
}
