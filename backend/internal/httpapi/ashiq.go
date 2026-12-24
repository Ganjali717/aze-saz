package httpapi

import (
	"net/http"
	"slices"

	"github.com/Ganjali717/aze-saz/backend/internal/service"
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
	if err != nil {
		fail(w, r, err)
		return
	}
	site, err := a.cms.Public(r.Context())
	if err != nil {
		fail(w, r, err)
		return
	}
	if site.Lineage.HideUnproven {
		l.Edges = slices.DeleteFunc(l.Edges, func(e service.LineageEdge) bool { return !e.Proven() })
	}
	pins, err := a.cms.LivePins(r.Context())
	if err != nil {
		fail(w, r, err)
		return
	}
	for _, n := range l.Nodes {
		if row, ok := pins[n.ID]; ok {
			l.Pins[n.Slug] = row
		}
	}
	writeItem(w, r, l, nil)
}
