package main

import (
	"context"
	"io"
	"log/slog"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
)

// Demo media never reach production: the command refuses before it
// touches the database or the object store.
func TestMediaDemoRefusedInProduction(t *testing.T) {
	cfg := config.Config{Env: config.EnvProduction, DatabaseURL: "postgres://***@db.invalid/x", S3Endpoint: "http://s3.invalid"}
	err := mediaCmd(context.Background(), cfg, slog.New(slog.NewTextHandler(io.Discard, nil)), []string{"demo"})
	if err == nil || !strings.Contains(err.Error(), "not loaded when APP_ENV=production") {
		t.Fatalf("err = %v", err)
	}
}
