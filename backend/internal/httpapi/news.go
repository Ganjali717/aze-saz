package httpapi

import (
	"net/http"

	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

func (a *api) news(w http.ResponseWriter, r *http.Request) {
	p, err := listParams(r, store.CollectionFields["news"]...)
	if err != nil {
		fail(w, r, err)
		return
	}
	l, err := a.catalog.News(r.Context(), p)
	writeList(w, r, l, err)
}

func (a *api) newsItem(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	d, err := a.catalog.NewsItem(r.Context(), r.PathValue("slug"))
	writeItem(w, r, d, err)
}
