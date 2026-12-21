package postgres

import (
	"context"
	"database/sql"
	"fmt"

	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"

	"github.com/Ganjali717/aze-saz/backend/migrations"
)

// MigrationResult reports a migration run; only versions, safe to log.
type MigrationResult struct {
	From, To int64
	Applied  []int64
}

// Migrate runs the embedded goose migrations. direction is "up" or "down"
// (one step). It must connect as goyce_migrator: the application role has no
// DDL rights (ADR-0002).
func Migrate(ctx context.Context, dsn, direction string) (MigrationResult, error) {
	cfg, err := parseConfig(dsn)
	if err != nil {
		return MigrationResult{}, err
	}
	sqlDB := stdlib.OpenDB(*cfg.ConnConfig)
	defer sqlDB.Close()
	return migrate(ctx, sqlDB, direction)
}

func migrate(ctx context.Context, sqlDB *sql.DB, direction string) (MigrationResult, error) {
	p, err := goose.NewProvider(goose.DialectPostgres, sqlDB, migrations.FS)
	if err != nil {
		return MigrationResult{}, err
	}
	var res MigrationResult
	if res.From, err = p.GetDBVersion(ctx); err != nil {
		return res, err
	}
	var results []*goose.MigrationResult
	switch direction {
	case "up":
		results, err = p.Up(ctx)
	case "down":
		var r *goose.MigrationResult
		if r, err = p.Down(ctx); r != nil {
			results = append(results, r)
		}
	default:
		return res, fmt.Errorf("migrate: unknown direction %q (up or down)", direction)
	}
	for _, r := range results {
		if r != nil && r.Source != nil {
			res.Applied = append(res.Applied, r.Source.Version)
		}
	}
	if err != nil {
		return res, err
	}
	res.To, err = p.GetDBVersion(ctx)
	return res, err
}
