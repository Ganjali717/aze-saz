// Command api runs the portal's HTTP API.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/httpapi"
	"github.com/Ganjali717/aze-saz/backend/internal/seed"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/memory"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
)

// Set at build time: -ldflags "-X main.version=... -X main.commit=...".
var (
	version = "dev"
	commit  = "unknown"
)

const shutdownTimeout = 10 * time.Second

func main() {
	if err := run(os.Args[1:]); err != nil {
		// Errors pass through the redacting logger: no DSN reaches stderr/stdout.
		slog.Error("api stopped", "err", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}

	logger := newLogger(cfg.LogFormat)
	slog.SetDefault(logger)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	cmd := "serve"
	if len(args) > 0 {
		cmd, args = args[0], args[1:]
	}
	switch cmd {
	case "serve":
		if len(args) > 0 {
			return errors.New(usage)
		}
		return serve(ctx, cfg, logger)
	case "migrate":
		return migrateCmd(ctx, cfg, logger, args)
	case "seed":
		if len(args) > 0 {
			return errors.New(usage)
		}
		return seedCmd(ctx, cfg, logger)
	case "import":
		return importCmd(ctx, cfg, logger, args)
	default:
		return errors.New(usage)
	}
}

func serve(ctx context.Context, cfg config.Config, logger *slog.Logger) error {
	st, closeStore, err := openStore(ctx, cfg, logger)
	if err != nil {
		return err
	}
	defer closeStore()

	srv := &http.Server{
		Addr: cfg.Addr,
		Handler: httpapi.New(httpapi.Options{
			Logger:       logger,
			Build:        httpapi.BuildInfo{Version: version, Commit: commit},
			Catalog:      service.NewCatalog(st),
			Ready:        readiness(st, cfg.MediaDir),
			TrustedProxy: cfg.TrustedProxy,
			Env:          cfg.Env,
			BaseURL:      cfg.BaseURL,
		}),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		logger.Info("api listening", "addr", cfg.Addr, "env", cfg.Env, "base_url", cfg.BaseURL, "version", version, "commit", commit)
		errCh <- srv.ListenAndServe()
	}()

	select {
	case err := <-errCh:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return nil
	case <-ctx.Done():
	}

	logger.Info("shutting down")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()
	return srv.Shutdown(shutdownCtx)
}

// openStore returns the content store: PostgreSQL when DATABASE_URL is set
// (required in production), otherwise the sample data in memory
// (development and staging only) or an empty catalog (test).
func openStore(ctx context.Context, cfg config.Config, logger *slog.Logger) (store.Store, func(), error) {
	if cfg.DatabaseURL != "" {
		pool, err := postgres.Connect(ctx, cfg.DatabaseURL)
		if err != nil {
			return nil, nil, err
		}
		var st store.Store = postgres.New(pool)
		// Development and staging show drafts (imported research data) with
		// the «Yoxlanılır» badge; production serves published items only.
		preview := seed.Enabled(cfg.Env)
		if preview {
			st = store.WithPreview(st)
		}
		logger.Info("content store", "kind", "postgres", "draft_preview", preview)
		return st, pool.Close, nil
	}
	if !seed.Enabled(cfg.Env) {
		logger.Warn("no content store configured: serving an empty catalog", "env", cfg.Env)
		return memory.New(store.Dataset{}), func() {}, nil
	}
	d, err := seed.Load()
	if err != nil {
		return nil, nil, err
	}
	logger.Info("content store", "kind", "memory", "ashiqs", len(d.Ashiqs), "havas", len(d.Havas))
	return memory.New(d), func() {}, nil
}

// readiness checks the store and that MEDIA_DIR is writable.
func readiness(st store.Store, mediaDir string) func(context.Context) map[string]error {
	return func(ctx context.Context) map[string]error {
		return map[string]error{
			"store":     st.Ping(ctx),
			"media_dir": writable(mediaDir),
		}
	}
}

func writable(dir string) error {
	f, err := os.CreateTemp(dir, ".ready-*")
	if err != nil {
		return fmt.Errorf("media dir not writable: %w", err)
	}
	name := f.Name()
	return errors.Join(f.Close(), os.Remove(name))
}

func newLogger(format config.LogFormat) *slog.Logger {
	var h slog.Handler = slog.NewTextHandler(os.Stdout, nil)
	if format == config.LogJSON {
		h = slog.NewJSONHandler(os.Stdout, nil)
	}
	return slog.New(httpapi.WithRequestID(httpapi.WithRedaction(h)))
}
