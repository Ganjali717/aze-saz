package httpapi

import (
	"fmt"
	"net/http"
	"strings"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

func (a *api) publications(w http.ResponseWriter, r *http.Request) {
	p, err := listParams(r, store.CollectionFields["publication"]...)
	if err != nil {
		fail(w, r, err)
		return
	}
	l, err := a.catalog.Publications(r.Context(), p)
	writeList(w, r, l, err)
}

func (a *api) publication(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	d, err := a.catalog.Publication(r.Context(), r.PathValue("slug"))
	writeItem(w, r, d, err)
}

// exportLimit caps one bibliography export; the library filters narrow it.
const exportLimit = 1000

// publicationsExport returns the filtered library as a plain-text
// bibliography. Only format=txt exists in M1; BibTeX, RIS and CSV come later.
func (a *api) publicationsExport(w http.ResponseWriter, r *http.Request) {
	allowed := append([]string{"q", "format"}, store.CollectionFields["publication"]...)
	raw, err := params(r, allowed...)
	if err != nil {
		fail(w, r, err)
		return
	}
	if f, ok := raw["format"]; ok && f != "txt" {
		fail(w, r, badParam("format must be txt"))
		return
	}
	p := listParamsFrom(raw, store.CollectionFields["publication"])
	p.Limit = exportLimit
	l, err := a.catalog.Publications(r.Context(), p)
	if err != nil {
		fail(w, r, err)
		return
	}
	labels, err := a.catalog.TaxonomyLabels(r.Context(), domain.TaxPubType)
	if err != nil {
		fail(w, r, err)
		return
	}
	var b strings.Builder
	for i, pub := range l.Items {
		fmt.Fprintf(&b, "%d. %s", i+1, bibliographyLine(pub, labels[pub.Type]))
		b.WriteString("\n")
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="bibliography.txt"`)
	_, _ = w.Write([]byte(b.String()))
}

// bibliographyLine formats "Authors. Title. Year. Type." and leaves out
// unknown parts instead of inventing them.
func bibliographyLine(p domain.Publication, typeLabel string) string {
	var parts []string
	add := func(s string) {
		if s = strings.TrimRight(strings.TrimSpace(s), "."); s != "" {
			parts = append(parts, s)
		}
	}
	add(strings.Join(p.Authors, ", "))
	add(p.Title)
	if p.Year != nil {
		add(fmt.Sprint(*p.Year))
	}
	add(typeLabel)
	return strings.Join(parts, ". ") + "."
}
