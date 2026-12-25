package httpapi

import (
	"net/http"
	"testing"
)

// QA #238.
func TestZeroByteIsABadRequest(t *testing.T) {
	h := newTestAPI(t, nil)
	for _, target := range []string{"/api/v1/search?q=%00a", "/api/v1/cms/items?q=%00", "/api/v1/havas?q=a%00", "/api/v1/havas/%00"} {
		if rec := get(h, target); rec.Code != http.StatusBadRequest {
			t.Errorf("%s: %d", target, rec.Code)
		}
	}
}
