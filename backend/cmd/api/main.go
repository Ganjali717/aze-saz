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
)

// Set at build time: -ldflags "-X main.version=... -X main.commit=...".
var (
	version = "dev"
	commit  = "unknown"
)

const shutdownTimeout = 10 * time.Second

func main() {
	if err := run(); err != nil {
		slog.Error("api stopped", "err", err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}

	logger := newLogger(cfg.LogFormat)
	slog.SetDefault(logger)

	st, err := openStore(cfg.Env, logger)
	if err != nil {
		return err
	}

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

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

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

// openStore returns the content store. Until the postgres adapter (M1.5) the
// store lives in memory; sample data is loaded only in development and
// staging, never in production.
func openStore(env config.Env, logger *slog.Logger) (store.Store, error) {
	if !seed.Enabled(env) {
		logger.Warn("no content store configured yet: serving an empty catalog", "env", env)
		return memory.New(store.Dataset{}), nil
	}
	d, err := seed.Load()
	if err != nil {
		return nil, err
	}
	logger.Info("sample data loaded", "ashiqs", len(d.Ashiqs), "havas", len(d.Havas))
	return memory.New(d), nil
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
