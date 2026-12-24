package cms_test

import (
	"errors"
	"net/url"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
)

var first = cms.Paging{Page: 1, Size: cms.DefaultPageSize}

func TestPagingOf(t *testing.T) {
	for q, want := range map[string]cms.Paging{
		"":                    {Page: 1, Size: 50},
		"page=3&pageSize=25":  {Page: 3, Size: 25},
		"pageSize=100&kind=x": {Page: 1, Size: 100},
	} {
		v, _ := url.ParseQuery(q)
		if got, err := cms.PagingOf(v); err != nil || got != want {
			t.Errorf("%q: %+v %v", q, got, err)
		}
	}
	for _, q := range []string{"page=0", "page=-1", "page=x", "page=1000000", "pageSize=101", "pageSize=0", "pageSize=1e3"} {
		v, _ := url.ParseQuery(q)
		if _, err := cms.PagingOf(v); !errors.As(err, new(cms.ValidationError)) {
			t.Errorf("%q must be refused: %v", q, err)
		}
	}
	if o := (cms.Paging{Page: 3, Size: 25}).Offset(); o != 50 {
		t.Errorf("offset %d", o)
	}
}
