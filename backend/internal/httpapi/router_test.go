package httpapi

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
)

func discardLogger() *slog.Logger { return slog.New(slog.NewTextHandler(io.Discard, nil)) }

func TestRoutes(t *testing.T) {
	h := New(discardLogger(), BuildInfo{Version: "1.2.3", Commit: "abc123"})

	tests := []struct {
		name       string
		method     string
		path       string
		wantStatus int
		wantBody   map[string]any
		wantAllow  string
	}{
		{
			name:       "health",
			method:     http.MethodGet,
			path:       "/api/v1/health",
			wantStatus: http.StatusOK,
			wantBody:   map[string]any{"status": "ok", "version": "1.2.3", "commit": "abc123"},
		},
		{
			name:       "unknown api path is a JSON 404",
			method:     http.MethodGet,
			path:       "/api/v1/nope",
			wantStatus: http.StatusNotFound,
			wantBody: map[string]any{"error": map[string]any{
				"code": "not_found", "message": "no resource at /api/v1/nope",
			}},
		},
		{
			name:       "non-api path is a JSON 404 until the SPA is served (M4)",
			method:     http.MethodGet,
			path:       "/ashiqs",
			wantStatus: http.StatusNotFound,
			wantBody: map[string]any{"error": map[string]any{
				"code": "not_found", "message": "no resource at /ashiqs",
			}},
		},
		{
			name:       "wrong method is a JSON 405",
			method:     http.MethodPost,
			path:       "/api/v1/health",
			wantStatus: http.StatusMethodNotAllowed,
			wantAllow:  "GET",
			wantBody: map[string]any{"error": map[string]any{
				"code": "method_not_allowed", "message": "method POST is not allowed for /api/v1/health",
			}},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, httptest.NewRequest(tt.method, tt.path, nil))

			if rec.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", rec.Code, tt.wantStatus)
			}
			if ct := rec.Header().Get("Content-Type"); ct != "application/json; charset=utf-8" {
				t.Fatalf("Content-Type = %q", ct)
			}
			if allow := rec.Header().Get("Allow"); allow != tt.wantAllow {
				t.Fatalf("Allow = %q, want %q", allow, tt.wantAllow)
			}
			assertJSON(t, rec.Body.Bytes(), tt.wantBody)
		})
	}
}

func TestRecoverPanics(t *testing.T) {
	h := recoverPanics(discardLogger(), http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		panic("boom")
	}))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/health", nil))

	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500", rec.Code)
	}
	assertJSON(t, rec.Body.Bytes(), map[string]any{"error": map[string]any{
		"code": "internal", "message": "internal server error",
	}})
}

func assertJSON(t *testing.T, body []byte, want map[string]any) {
	t.Helper()
	var got map[string]any
	if err := json.Unmarshal(body, &got); err != nil {
		t.Fatalf("body is not JSON: %v\n%s", err, body)
	}
	gotJSON, _ := json.Marshal(got)
	wantJSON, _ := json.Marshal(want)
	if string(gotJSON) != string(wantJSON) {
		t.Fatalf("body = %s, want %s", gotJSON, wantJSON)
	}
}
