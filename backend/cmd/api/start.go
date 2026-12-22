package main

import (
	"context"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
)

// start is the production entrypoint of the api image (distroless, no
// shell): the steps of scripts/api-run.sh that production needs. Seed and
// the research import stay in the local stack.
func start(ctx context.Context, cfg config.Config, logger *slog.Logger) error {
	if cfg.MigrateDatabaseURL != "" {
		if err := migrateCmd(ctx, cfg, logger, []string{"up"}); err != nil {
			return err
		}
	}
	// Reference lists after the schema, in every environment (insert-only).
	if cfg.DatabaseURL != "" {
		if err := referenceSync(ctx, cfg, logger); err != nil {
			return err
		}
	}
	if cfg.S3Endpoint != "" {
		if err := storageInit(ctx, cfg, logger); err != nil {
			return err
		}
	}
	return serve(ctx, cfg, logger)
}

// health asks the API on this machine for /api/v1/health; the container
// HEALTHCHECK of an image without curl.
func health(ctx context.Context, cfg config.Config) error {
	_, port, err := net.SplitHostPort(cfg.Addr)
	if err != nil {
		return fmt.Errorf("health: API_ADDR %q: %w", cfg.Addr, err)
	}
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://"+net.JoinHostPort("127.0.0.1", port)+"/api/v1/health", nil)
	if err != nil {
		return err
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return fmt.Errorf("health: %w", err)
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("health: status %d", res.StatusCode)
	}
	return nil
}
