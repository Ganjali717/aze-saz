package postgres_test

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/cms/cmstest"
	"github.com/Ganjali717/aze-saz/backend/internal/mail"
)

// Two-factor set-up on PostgreSQL; a code, a recovery code and a set-up are
// each good once, also for requests at the same moment.
func TestTwoFactorOnPostgres(t *testing.T) {
	svc, repo := cmsService(t)
	now := time.Date(2026, 12, 25, 10, 0, 0, 0, time.UTC)
	svc.SetClock(func() time.Time { return now })
	ctx := context.Background()
	const email, pw, ip = "leyla@test.az", "uzun-parol-2026", "192.0.2.1"
	if err := svc.CreateUser(ctx, nil, email, pw, cms.RoleContentEditor); err != nil {
		t.Fatal(err)
	}
	if list, err := repo.ListUsers(ctx); err != nil || len(list) != 1 || !list[0].TOTPPending {
		t.Fatalf("%v %+v", err, list)
	}
	once := func(what string, f func() error) {
		t.Helper()
		var good atomic.Int32
		var wg sync.WaitGroup
		for range 4 {
			wg.Go(func() {
				if f() == nil {
					good.Add(1)
				}
			})
		}
		wg.Wait()
		if good.Load() != 1 {
			t.Errorf("%s: good %d times", what, good.Load())
		}
	}
	setup := func() (secret []byte, codes []string) {
		t.Helper()
		s, err := svc.StartLogin(ctx, email, pw, ip)
		if err != nil || s.Token == "" {
			t.Fatalf("%+v %v", s, err)
		}
		v, err := svc.OpenEnrolment(ctx, s.Token)
		if err != nil {
			t.Fatal(err)
		}
		secret, _ = auth.ParseSecret(v.Secret)
		var mu sync.Mutex
		once("the set-up", func() error {
			_, c, err := svc.ConfirmEnrolment(ctx, s.Token, auth.TOTPCode(secret, now), ip)
			if err == nil {
				mu.Lock()
				codes = c
				mu.Unlock()
			}
			return err
		})
		return secret, codes
	}
	login := func(code string) error {
		_, err := svc.Login(ctx, email, pw, code, ip)
		return err
	}
	secret, codes := setup()
	now = now.Add(time.Minute)
	once("a code of the app", func() error { return login(auth.TOTPCode(secret, now)) })
	once("a recovery code", func() error { return login(codes[0]) })
	u, err := repo.UserByEmail(ctx, email)
	if err != nil {
		t.Fatal(err)
	}
	if left, err := repo.RecoveryCodesLeft(ctx, u.ID); err != nil || left != cms.RecoveryCodes-1 {
		t.Errorf("%d codes left, %v", left, err)
	}
	in, err := svc.Login(ctx, email, pw, codes[1], ip)
	if err != nil {
		t.Fatal(err)
	}

	until := now.Add(time.Hour)
	if err := repo.RecordFailure(ctx, u.ID, 9, now, &until); err != nil {
		t.Fatal(err)
	}
	if err := svc.ResetTOTP(ctx, nil, u.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Authenticate(ctx, in.Token, ip); !errors.Is(err, cms.ErrNoSession) {
		t.Errorf("signed in after the reset: %v", err)
	}
	if u, err = repo.UserByEmail(ctx, email); err != nil || u.TOTPSealed != nil || u.TOTPLastStep != 0 || u.LockedUntil != nil || u.FailedLogins != 0 {
		t.Errorf("left behind: %+v %v", u, err)
	}
	if err := login(codes[2]); !errors.Is(err, cms.ErrInvalidCredentials) {
		t.Errorf("an old recovery code: %v", err)
	}
	if secret, _ = setup(); login(auth.TOTPCode(secret, now.Add(30*time.Second))) != nil {
		t.Error("the new phone does not sign in")
	}
}

type oneLetter struct{ text atomic.Value }

func (l *oneLetter) Send(_ context.Context, x mail.Letter) error {
	l.text.Store(x.Text)
	return nil
}

// A forgotten password on PostgreSQL: four uses of one link at the same
// moment set one password.
func TestResetOnPostgres(t *testing.T) {
	svc, repo := cmsService(t)
	now := time.Date(2026, 12, 25, 10, 0, 0, 0, time.UTC)
	svc.SetClock(func() time.Time { return now })
	box := &oneLetter{}
	svc.SetMail(box, "https://portal.example")
	ctx := context.Background()
	const email, ip = "leyla@test.az", "192.0.2.1"
	secret, err := cmstest.WithTOTP(ctx, svc, repo, email, "uzun-parol-2026", cms.RoleContentEditor)
	if err != nil {
		t.Fatal(err)
	}
	link := func() string {
		if err := svc.RequestReset(ctx, "LEYLA@test.az", ip); err != nil {
			t.Fatal(err)
		}
		svc.WaitMail()
		text, _ := box.text.Load().(string)
		_, rest, _ := strings.Cut(text, "#")
		return rest[:43]
	}
	first := link()
	token := link()
	if _, err := svc.OpenReset(ctx, first); err == nil {
		t.Error("the first link works after the second")
	}
	var good atomic.Int32
	var wg sync.WaitGroup
	for i := range 4 {
		wg.Go(func() {
			if _, err := svc.UseReset(ctx, token, fmt.Sprintf("tamam-yeni-parol-%d", i), auth.TOTPCode(secret, now), ip); err == nil {
				good.Add(1)
			}
		})
	}
	wg.Wait()
	if good.Load() != 1 {
		t.Errorf("the link worked %d times", good.Load())
	}
	now = now.Add(48 * time.Hour)
	if _, err := svc.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	if n, err := repo.ResetsSince(ctx, mustUser(t, repo, email), now.Add(-72*time.Hour)); err != nil || n != 0 {
		t.Errorf("%d old links stay, %v", n, err)
	}
}

func mustUser(t *testing.T, repo cms.Accounts, email string) string {
	t.Helper()
	u, err := repo.UserByEmail(context.Background(), email)
	if err != nil {
		t.Fatal(err)
	}
	return u.ID
}

// The mark in «Komanda» comes from the last letter that says something about
// the address.
func TestMailUnverifiedOnPostgres(t *testing.T) {
	svc, repo := cmsService(t)
	ctx := context.Background()
	if _, err := cmstest.WithTOTP(ctx, svc, repo, "leyla@test.az", "uzun-parol-2026", cms.RoleContentEditor); err != nil {
		t.Fatal(err)
	}
	u, err := repo.UserByEmail(ctx, "leyla@test.az")
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct {
		action string
		want   bool
	}{{"login", false}, {"letter_unverified", true}, {"letter_failed", true}, {"letter_sent", false}, {"letter_unverified", true}} {
		if err := repo.Audit(ctx, cms.AuditEntry{ActorEmail: "system", Action: c.action, EntityKind: "user", EntityID: u.ID}); err != nil {
			t.Fatal(err)
		}
		if list, err := repo.ListUsers(ctx); err != nil || len(list) != 1 || list[0].MailUnverified != c.want {
			t.Errorf("after %s: %+v %v", c.action, list, err)
		}
	}
}
