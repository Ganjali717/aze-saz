package httpapi

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/Ganjali717/aze-saz/backend/internal/search"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// Query parameter limits (SECURITY.md §4: strict input validation).
const (
	defaultLimit  = 20
	maxLimit      = 100
	maxParamRunes = 200
	// A cursor holds the sort key of the last item, which is its whole title:
	// 444 characters for one book already (QA #249).
	maxCursorRunes = 8192
)

// errBadParam is a 400 with a message safe to show to the client.
type errBadParam struct{ msg string }

func (e errBadParam) Error() string { return e.msg }

func badParam(format string, args ...any) error { return errBadParam{fmt.Sprintf(format, args...)} }

// params validates the query string of r: every name must be in allowed,
// appear at most once and stay within maxParamRunes. Values are returned NFC
// normalised.
func params(r *http.Request, allowed ...string) (map[string]string, error) {
	out := map[string]string{}
	for name, values := range r.URL.Query() {
		if !slices.Contains(allowed, name) {
			return nil, badParam("unknown query parameter %q", name)
		}
		if len(values) != 1 {
			return nil, badParam("query parameter %q must appear once", name)
		}
		v := search.NFC(strings.TrimSpace(values[0]))
		limit := maxParamRunes
		if name == "cursor" {
			limit = maxCursorRunes
		}
		if len([]rune(v)) > limit {
			return nil, badParam("query parameter %q is longer than %d characters", name, limit)
		}
		if v != "" {
			out[name] = v
		}
	}
	return out, nil
}

// listParams parses a list request: the collection filters plus q, limit and
// cursor.
func listParams(r *http.Request, filters ...string) (service.ListParams, error) {
	allowed := append([]string{"q", "limit", "cursor"}, filters...)
	raw, err := params(r, allowed...)
	if err != nil {
		return service.ListParams{}, err
	}
	p := listParamsFrom(raw, filters)
	if v, ok := raw["limit"]; ok {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > maxLimit {
			return service.ListParams{}, badParam("limit must be an integer from 1 to %d", maxLimit)
		}
		p.Limit = n
	}
	if v, ok := raw["cursor"]; ok {
		c, err := decodeCursor(v)
		if err != nil {
			return service.ListParams{}, badParam("invalid cursor")
		}
		p.After = c
	}
	return p, nil
}

// Cursors are opaque to clients: base64url of the keyset position.
func encodeCursor(c *store.Cursor) *string {
	if c == nil {
		return nil
	}
	b, _ := json.Marshal(c)
	s := base64.RawURLEncoding.EncodeToString(b)
	return &s
}

func decodeCursor(s string) (*store.Cursor, error) {
	b, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil {
		return nil, err
	}
	var c store.Cursor
	dec := json.NewDecoder(strings.NewReader(string(b)))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&c); err != nil || c.ID == "" {
		return nil, errors.New("bad cursor")
	}
	return &c, nil
}

// noParams rejects any query parameter on endpoints that take none and
// reports whether the request may proceed.
func noParams(w http.ResponseWriter, r *http.Request) bool {
	if _, err := params(r); err != nil {
		fail(w, r, err)
		return false
	}
	return true
}

func listParamsFrom(raw map[string]string, filters []string) service.ListParams {
	p := service.ListParams{Filters: map[string]string{}, Q: raw["q"], Limit: defaultLimit}
	for _, f := range filters {
		if v, ok := raw[f]; ok {
			p.Filters[f] = v
		}
	}
	return p
}
