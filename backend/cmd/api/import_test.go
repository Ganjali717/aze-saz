package main

import (
	"context"
	"io"
	"log/slog"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
)

func envConfig(t *testing.T, env string) config.Config {
	t.Helper()
	cfg, err := config.FromLookup(func(k string) (string, bool) {
		v, ok := map[string]string{"APP_ENV": env, "DATABASE_URL": "postgres://***@db/x"}[k]
		return v, ok
	})
	if err != nil {
		t.Fatal(err)
	}
	cfg.DatabaseURL = "" // the gates come before any connection
	return cfg
}

// TestImportAndSeedGates: research import runs in development and staging,
// never in production; synthetic «Nümunə» data only in development.
func TestImportAndSeedGates(t *testing.T) {
	ctx := context.Background()
	for env, want := range map[string]string{"development": "DATABASE_URL is not set", "staging": "DATABASE_URL is not set", "production": "not imported when APP_ENV=production"} {
		if err := importCmd(ctx, envConfig(t, env), discardLog, []string{"research/x/data"}); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("import %s: %v", env, err)
		}
	}
	for env, want := range map[string]string{"development": "DATABASE_URL is not set", "staging": "not loaded when APP_ENV=staging", "production": "not loaded when APP_ENV=production"} {
		if err := seedCmd(ctx, envConfig(t, env), discardLog); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("seed %s: %v", env, err)
		}
	}
}

var discardLog = slog.New(slog.NewTextHandler(io.Discard, nil))

func TestSamplePurgeRefusedInProduction(t *testing.T) {
	if err := samplePurge(context.Background(), envConfig(t, "production"), discardLog); err == nil || !strings.Contains(err.Error(), "not run when APP_ENV=production") {
		t.Fatal(err)
	}
}
