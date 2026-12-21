package httpapi

import (
	"net/http"

	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

func (a *api) glossary(w http.ResponseWriter, r *http.Request) {
	p, err := listParams(r, store.CollectionFields["glossary"]...)
	if err != nil {
		fail(w, r, err)
		return
	}
	l, err := a.catalog.Glossary(r.Context(), p)
	writeList(w, r, l, err)
}

func (a *api) images(w http.ResponseWriter, r *http.Request) {
	p, err := listParams(r, store.CollectionFields["image"]...)
	if err != nil {
		fail(w, r, err)
		return
	}
	l, err := a.catalog.Images(r.Context(), p)
	writeList(w, r, l, err)
}
