package cms_test

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/cms/cmstest"
)

// Local test users (EM 2026-12-22): real TOTP, login only in development,
// codes only for is_demo accounts, real accounts never overwritten.
func TestDemoUsers(t *testing.T) {
	ctx := context.Background()
	repo := cmstest.New()
	keys, err := auth.ParseKeys(strings.Repeat("5a", 32))
	if err != nil {
		t.Fatal(err)
	}
	svc := cms.NewService(repo, repo, repo, keys, slog.New(slog.NewTextHandler(io.Discard, nil)))
	now := time.Date(2026, 12, 22, 10, 0, 5, 0, time.UTC)
	svc.SetClock(func() time.Time { return now })
	secret := []byte("0123456789abcdefghij")
	const pw = "Demo-password-2026-x"

	created, skipped, err := svc.EnsureDemoUser(ctx, "demo-admin@goyce.local", pw, secret, cms.RoleSuperAdmin)
	if err != nil || !created || skipped {
		t.Fatalf("create: %v %v %v", created, skipped, err)
	}
	if created, _, _ = svc.EnsureDemoUser(ctx, "demo-admin@goyce.local", pw, secret, cms.RoleSuperAdmin); created {
		t.Fatal("second run must update, not create")
	}
	users, _ := repo.ListUsers(ctx)
	if len(users) != 1 || !users[0].IsDemo {
		t.Fatalf("users: %+v", users)
	}

	code, left, err := svc.DemoTOTPCode(ctx, "demo-admin@goyce.local")
	if err != nil || code != auth.TOTPCode(secret, now) || left != 25 {
		t.Fatalf("code %q left %d err %v", code, left, err)
	}

	// Off by default (staging, production): the right password and code fail.
	if _, err := svc.Login(ctx, "demo-admin@goyce.local", pw, code, "192.0.2.7"); !errors.Is(err, cms.ErrInvalidCredentials) {
		t.Fatalf("demo login outside development: %v", err)
	}
	svc.SetDemoLogin(true)
	now = now.Add(30 * time.Second) // a fresh code: the last step is spent
	code, _, _ = svc.DemoTOTPCode(ctx, "demo-admin@goyce.local")
	if _, err := svc.Login(ctx, "demo-admin@goyce.local", pw, code, "192.0.2.7"); err != nil {
		t.Fatalf("demo login in development: %v", err)
	}
	// TOTP is not bypassed: a wrong code still fails.
	now = now.Add(30 * time.Second)
	if _, err := svc.Login(ctx, "demo-admin@goyce.local", pw, "000000", "192.0.2.8"); err == nil {
		t.Fatal("wrong code accepted")
	}

	// A real account: no codes, never overwritten.
	if _, err := svc.CreateUser(ctx, nil, "real@goyce.local", "Real-password-2026-x", cms.RoleSuperAdmin); err != nil {
		t.Fatal(err)
	}
	if _, _, err := svc.DemoTOTPCode(ctx, "real@goyce.local"); !errors.Is(err, cms.ErrForbidden) {
		t.Fatalf("code for a real account: %v", err)
	}
	if _, skipped, _ := svc.EnsureDemoUser(ctx, "real@goyce.local", pw, secret, cms.RoleContentEditor); !skipped {
		t.Fatal("a real account was overwritten")
	}
}
