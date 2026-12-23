package main

import (
	"context"
	"io"
	"log/slog"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/memory"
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

// TestNoBuiltInDataOutsideDevelopment: staging and production never serve
// the built-in sample data; without a database they do not start.
func TestNoBuiltInDataOutsideDevelopment(t *testing.T) {
	for _, env := range []string{"staging", "production"} {
		cfg := envConfig(t, env)
		if _, _, _, err := openStore(context.Background(), cfg, discardLog); err == nil || !strings.Contains(err.Error(), "is required when APP_ENV="+env) {
			t.Errorf("%s: %v", env, err)
		}
	}
	st, _, _, err := openStore(context.Background(), envConfig(t, "development"), discardLog)
	if err != nil || st == nil {
		t.Fatalf("development: %v", err)
	}
}

func TestServedSamples(t *testing.T) {
	// The development store is the built-in sample data: it serves samples.
	st, _, _, err := openStore(context.Background(), envConfig(t, "development"), discardLog)
	if err != nil {
		t.Fatal(err)
	}
	got, err := servedSamples(context.Background(), st)
	if err != nil || len(got) == 0 {
		t.Fatalf("%v %v", got, err)
	}
	empty, _ := servedSamples(context.Background(), memory.New(store.Dataset{}))
	if len(empty) != 0 {
		t.Fatalf("empty store: %v", empty)
	}
}
