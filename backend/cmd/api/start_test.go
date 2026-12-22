package main

import (
	"context"
	"net"
	"net/http"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
)

// `api health` is the healthcheck of the distroless api image.
func TestHealthCommand(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	status := http.StatusOK
	srv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v1/health" {
			http.NotFound(w, r)
			return
		}
		w.WriteHeader(status)
	})}
	go func() { _ = srv.Serve(ln) }()
	t.Cleanup(func() { _ = srv.Close() })
	_, port, _ := net.SplitHostPort(ln.Addr().String())
	cfg := config.Config{Addr: ":" + port}
	if err := health(context.Background(), cfg); err != nil {
		t.Fatalf("healthy API: %v", err)
	}
	status = http.StatusServiceUnavailable
	if err := health(context.Background(), cfg); err == nil {
		t.Fatal("503 must fail the healthcheck")
	}
	if err := health(context.Background(), config.Config{Addr: "bad"}); err == nil {
		t.Fatal("bad API_ADDR must fail")
	}
}
