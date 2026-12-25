package httpapi

import (
	"net/http"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// QA #241: a page of the menu without a text is no error, an unknown one is.
func TestUnwrittenPage(t *testing.T) {
	h := newTestAPIWith(t, store.Dataset{}, nil)
	if rec := get(h, "/api/v1/pages/missiya"); rec.Code != http.StatusNoContent || rec.Body.Len() != 0 {
		t.Errorf("missiya: %d %s", rec.Code, rec.Body)
	}
	if rec := get(h, "/api/v1/pages/yoxdur"); rec.Code != http.StatusNotFound {
		t.Errorf("yoxdur: %d", rec.Code)
	}
}
