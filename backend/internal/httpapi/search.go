package httpapi

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/Ganjali717/aze-saz/backend/internal/service"
)

// Search page sizes: the overlay shows a few hits per group across all
// categories, a single category shows more.
const (
	searchLimitAll    = 5
	searchLimitSingle = 20
	searchLimitMax    = 50
)

// search is one endpoint for both the Ctrl+K overlay and the search page;
// they differ only in limit.
func (a *api) search(w http.ResponseWriter, r *http.Request) {
	raw, err := params(r, "q", "type", "limit")
	if err != nil {
		fail(w, r, err)
		return
	}
	cat := raw["type"]
	if cat != "" && !service.ValidSearchCategory(cat) {
		fail(w, r, badParam("unknown search type %q", cat))
		return
	}
	limit := searchLimitAll
	if cat != "" {
		limit = searchLimitSingle
	}
	if v, ok := raw["limit"]; ok {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > searchLimitMax {
			fail(w, r, badParam("limit must be an integer from 1 to %d", searchLimitMax))
			return
		}
		limit = n
	}
	if raw["q"] == "" {
		fail(w, r, badParam("q is required"))
		return
	}
	res, err := a.catalog.Search(r.Context(), raw["q"], cat, limit)
	if errors.Is(err, service.ErrBadQuery) {
		fail(w, r, badParam("q must have at least %d letters", service.MinSearchLength))
		return
	}
	writeItem(w, r, res, err)
}
