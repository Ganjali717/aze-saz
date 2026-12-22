package postgres_test

import (
	"context"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
	"github.com/Ganjali717/aze-saz/backend/internal/cms"
)

// Test users on PostgreSQL: created once, refreshed on rerun, a real
// account with the same e-mail untouched (migration 00008).
func TestDemoUsersOnPostgres(t *testing.T) {
	svc, repo := cmsService(t)
	ctx := context.Background()
	pw, _ := auth.NewToken()
	secret := []byte("0123456789abcdefghij")
	if created, skipped, err := svc.EnsureDemoUser(ctx, "demo-admin@goyce.local", pw, secret, cms.RoleSuperAdmin); err != nil || !created || skipped {
		t.Fatalf("create: %v %v %v", created, skipped, err)
	}
	if created, skipped, err := svc.EnsureDemoUser(ctx, "demo-admin@goyce.local", pw, secret, cms.RoleSuperAdmin); err != nil || created || skipped {
		t.Fatalf("rerun: %v %v %v", created, skipped, err)
	}
	u, err := repo.UserByEmail(ctx, "demo-admin@goyce.local")
	if err != nil || !u.IsDemo {
		t.Fatalf("user: %+v %v", u, err)
	}
	if _, err := svc.CreateUser(ctx, nil, "real@goyce.local", pw, cms.RoleSuperAdmin); err != nil {
		t.Fatal(err)
	}
	before, _ := repo.UserByEmail(ctx, "real@goyce.local")
	if _, skipped, err := svc.EnsureDemoUser(ctx, "real@goyce.local", "Other-password-2026", secret, cms.RoleContentEditor); err != nil || !skipped {
		t.Fatalf("real account: skipped=%v %v", skipped, err)
	}
	after, _ := repo.UserByEmail(ctx, "real@goyce.local")
	if after.PasswordHash != before.PasswordHash || after.Role != cms.RoleSuperAdmin || after.IsDemo {
		t.Fatal("real account changed")
	}
}
