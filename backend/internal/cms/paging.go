package cms

import (
	"net/url"
	"strconv"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// Sizes of a page of an office list.
const (
	DefaultPageSize = 50
	MaxPageSize     = 100
	maxPage         = 100_000
)

// MaxAll is how many items an action on «all of the filter» may take.
const MaxAll = 5000

// Paging asks for one page of a list; Page counts from 1.
type Paging struct {
	Page, Size int
}

// PagingOf reads page and pageSize of a query string.
func PagingOf(q url.Values) (Paging, error) {
	pg := Paging{Page: 1, Size: DefaultPageSize}
	for _, x := range []struct {
		name string
		to   *int
		most int
	}{{"page", &pg.Page, maxPage}, {"pageSize", &pg.Size, MaxPageSize}} {
		v := q.Get(x.name)
		if v == "" {
			continue
		}
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > x.most {
			return pg, ValidationError{"invalid page"}
		}
		*x.to = n
	}
	return pg, nil
}

// Offset is how many rows come before the page.
func (p Paging) Offset() int { return (p.Page - 1) * p.Size }

// PageOf is one page of a list with how many there are in all.
type PageOf[T any] struct {
	Items    []T `json:"items"`
	Total    int `json:"total"`
	Page     int `json:"page"`
	PageSize int `json:"pageSize"`
}

func pageOf[T any](items []T, total int, pg Paging) PageOf[T] {
	if items == nil {
		items = []T{}
	}
	return PageOf[T]{Items: items, Total: total, Page: pg.Page, PageSize: pg.Size}
}

// cut takes a page out of a short list that is read whole anyway.
func cut[T any](all []T, pg Paging) PageOf[T] {
	from := min(pg.Offset(), len(all))
	return pageOf(all[from:min(from+pg.Size, len(all))], len(all), pg)
}

// firstRefs parts what one request does now from what is left for the next.
func firstRefs(refs []domain.Ref) (now, rest []domain.Ref) {
	n := min(len(refs), MaxBulk)
	return refs[:n], refs[n:]
}
