package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/seed"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
)

const usage = `usage:
  api                 serve the HTTP API (same as "api serve")
  api serve
  api migrate up      apply all pending migrations   (MIGRATE_DATABASE_URL, role goyce_migrator)
  api migrate down    roll back the last migration
  api migrate status  print the schema version
  api seed            load the sample data            (DATABASE_URL; development and staging only)`

// migrateCmd runs goose migrations as the schema owner. It logs only
// versions: never the DSN.
func migrateCmd(ctx context.Context, cfg config.Config, logger *slog.Logger, args []string) error {
	if len(args) != 1 {
		return errors.New(usage)
	}
	if cfg.MigrateDatabaseURL == "" {
		return errors.New("migrate: MIGRATE_DATABASE_URL is not set")
	}
	switch args[0] {
	case "status":
		cur, latest, err := postgres.Version(ctx, cfg.MigrateDatabaseURL)
		if err != nil {
			return fmt.Errorf("migrate status: %w", err)
		}
		logger.Info("schema version", "current", cur, "latest", latest, "pending", latest > cur)
		return nil
	case "up", "down":
		res, err := postgres.Migrate(ctx, cfg.MigrateDatabaseURL, args[0])
		if err != nil {
			return fmt.Errorf("migrate %s: %w", args[0], err)
		}
		logger.Info("migrations done", "direction", args[0], "from", res.From, "to", res.To, "applied", len(res.Applied))
		return nil
	default:
		return errors.New(usage)
	}
}

// seedCmd upserts the embedded sample data into PostgreSQL. Refused outside
// development and staging, like the in-memory sample data. Logs only counts.
func seedCmd(ctx context.Context, cfg config.Config, logger *slog.Logger) error {
	if !seed.Enabled(cfg.Env) {
		return fmt.Errorf("seed: sample data is not loaded when APP_ENV=%s", cfg.Env)
	}
	if cfg.DatabaseURL == "" {
		return errors.New("seed: DATABASE_URL is not set")
	}
	d, err := seed.Load()
	if err != nil {
		return err
	}
	pool, err := postgres.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	stats, err := postgres.Load(ctx, pool, d)
	if err != nil {
		return fmt.Errorf("seed: %w", err)
	}
	logger.Info("sample data loaded", "items", stats.Items, "fields", stats.Fields, "relations", stats.Relations, "taxonomies", stats.Taxonomies)
	return nil
}
