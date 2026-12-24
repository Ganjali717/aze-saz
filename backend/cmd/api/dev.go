package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
)

// demoUsers: one local test user per role (EM 2026-12-22).
var demoUsers = []struct {
	email string
	role  cms.Role
}{
	{"demo-admin@goyce.local", cms.RoleSuperAdmin},
	{"demo-science@goyce.local", cms.RoleScienceEditor},
	{"demo-content@goyce.local", cms.RoleContentEditor},
	{"demo-media@goyce.local", cms.RoleMediaArchivist},
}

var errDevOnly = errors.New("dev: only with APP_ENV=development")

// devCmd: the local test users. Every subcommand refuses outside
// development. TOTP is never switched off: `dev totp` prints the real code.
func devCmd(ctx context.Context, cfg config.Config, logger *slog.Logger, args []string) error {
	if cfg.Env != config.EnvDevelopment {
		return errDevOnly
	}
	if len(args) == 0 {
		return errors.New(usage)
	}
	if args[0] == "creds" {
		_, _ = fmt.Fprintln(out, "Test users (development only, sign in at /cms/login):")
		for _, d := range demoUsers {
			_, _ = fmt.Fprintf(out, "  %-28s %s\n", d.email, d.role)
		}
		_, _ = fmt.Fprintln(out, "Password: the DEV_DEMO_PASSWORD line of .env (next to docker-compose.yml).")
		_, _ = fmt.Fprintln(out, "Code:     docker compose exec api api dev totp --email demo-admin@goyce.local")
		return nil
	}
	if cfg.DatabaseURL == "" {
		return errors.New("dev: DATABASE_URL is not set")
	}
	keys, err := auth.ParseKeys(cfg.AuthKey)
	if err != nil {
		return fmt.Errorf("dev: %w", err)
	}
	pool, err := postgres.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	svc := cms.NewService(postgres.NewCMS(pool), nil, nil, keys, logger)
	switch args[0] {
	case "users":
		if cfg.DevDemoPassword == "" || cfg.DevDemoTOTPSecret == "" {
			return errors.New("dev users: DEV_DEMO_PASSWORD and DEV_DEMO_TOTP_SECRET are not set (run scripts/dev-env.sh or dev-env.ps1)")
		}
		secret, err := auth.ParseSecret(cfg.DevDemoTOTPSecret)
		if err != nil || len(secret) < 16 {
			return errors.New("dev users: DEV_DEMO_TOTP_SECRET must be base32, at least 16 bytes")
		}
		for _, d := range demoUsers {
			created, skipped, err := svc.EnsureDemoUser(ctx, d.email, cfg.DevDemoPassword, secret, d.role)
			if err != nil {
				return fmt.Errorf("dev users: %s: %w", d.email, err)
			}
			logger.Info("test user", "email", d.email, "role", d.role, "created", created, "skipped_real_account", skipped)
		}
		return nil
	case "totp":
		email := ""
		if len(args) == 3 && args[1] == "--email" {
			email = strings.TrimSpace(args[2])
		} else if len(args) == 2 && strings.HasPrefix(args[1], "--email=") {
			email = strings.TrimSpace(strings.TrimPrefix(args[1], "--email="))
		}
		if email == "" {
			return errors.New(usage)
		}
		code, left, err := svc.DemoTOTPCode(ctx, email)
		if errors.Is(err, cms.ErrNotFound) || errors.Is(err, cms.ErrForbidden) {
			return fmt.Errorf("dev totp: %s is not a test user (demo-*@goyce.local)", email)
		}
		if err != nil {
			return err
		}
		_, _ = fmt.Fprintf(out, "%s  (valid %d more seconds)\n", code, left)
		return nil
	default:
		return errors.New(usage)
	}
}
