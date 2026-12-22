package main

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
)

// `api dev …` refuses outside development (EM 2026-12-22).
func TestDevCommandsDevelopmentOnly(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	for _, env := range []config.Env{config.EnvStaging, config.EnvProduction} {
		cfg := config.Config{Env: env, DatabaseURL: "postgres://x@127.0.0.1:1/x", DevDemoPassword: "p", DevDemoTOTPSecret: "AAAA"}
		for _, args := range [][]string{{"users"}, {"totp", "--email", "demo-admin@goyce.local"}, {"creds"}} {
			if err := devCmd(context.Background(), cfg, logger, args); !errors.Is(err, errDevOnly) {
				t.Errorf("%s %v: %v", env, args, err)
			}
		}
	}
}
