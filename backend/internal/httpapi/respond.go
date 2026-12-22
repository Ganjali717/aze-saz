package httpapi

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"github.com/Ganjali717/aze-saz/backend/internal/service"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// errorBody is the error envelope every API error uses (ARCHITECTURE §6).
type errorBody struct {
	Error errorDetail `json:"error"`
}

type errorDetail struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	// BaseURL is set on bad_origin: the address the portal must be opened
	// at, so the login page can say where (it is public, BASE_URL).
	BaseURL string `json:"baseUrl,omitempty"`
}

// writeBadOrigin refuses a mutating request from another origin and names
// the site's own address. The check itself is unchanged (Origin == BASE_URL).
func writeBadOrigin(w http.ResponseWriter, baseURL string) {
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusForbidden, errorBody{Error: errorDetail{Code: "bad_origin", Message: "request origin is not allowed; open the portal at its own address", BaseURL: baseURL}})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		slog.Error("encode response", "err", err)
	}
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, status, errorBody{Error: errorDetail{Code: code, Message: message}})
}

// fail maps service errors to responses. Internal details stay in the log.
func fail(w http.ResponseWriter, r *http.Request, err error) {
	var bad errBadParam
	switch {
	case errors.As(err, &bad):
		writeError(w, http.StatusBadRequest, "bad_request", bad.msg)
	case errors.Is(err, service.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "no resource at "+r.URL.Path)
	case errors.Is(err, service.ErrBadQuery):
		writeError(w, http.StatusBadRequest, "bad_request", "invalid query")
	default:
		slog.ErrorContext(r.Context(), "request failed", "path", r.URL.Path, "err", err)
		writeError(w, http.StatusInternalServerError, "internal", "internal server error")
	}
}

// listBody is the list envelope: {items, total, facets, nextCursor}.
type listBody[T any] struct {
	Items      []T                           `json:"items"`
	Total      int                           `json:"total"`
	Facets     map[string][]store.FacetValue `json:"facets"`
	NextCursor *string                       `json:"nextCursor"`
}

func writeList[T any](w http.ResponseWriter, r *http.Request, l service.List[T], err error) {
	if err != nil {
		fail(w, r, err)
		return
	}
	if l.Facets == nil {
		l.Facets = map[string][]store.FacetValue{}
	}
	writeJSON(w, http.StatusOK, listBody[T]{Items: l.Items, Total: l.Total, Facets: l.Facets, NextCursor: encodeCursor(l.Next)})
}

// writeItems writes an unpaginated sub-resource list (profile tabs) in the
// same envelope as paged lists.
func writeItems[T any](w http.ResponseWriter, r *http.Request, items []T, err error) {
	if items == nil {
		items = []T{}
	}
	writeList(w, r, service.List[T]{Items: items, Total: len(items)}, err)
}

func writeItem(w http.ResponseWriter, r *http.Request, v any, err error) {
	if err != nil {
		fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, v)
}
