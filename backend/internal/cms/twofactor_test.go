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

const (
	faEmail = "leyla@test.az"
	faPW    = "uzun-parol-2026"
	faIP    = "192.0.2.1"
)

type fa struct {
	*cms.Service
	t    *testing.T
	repo *cmstest.Repo
	now  time.Time
	id   string
}

func newFA(t *testing.T) *fa {
	t.Helper()
	keys, err := auth.ParseKeys(strings.Repeat("5a", 32))
	if err != nil {
		t.Fatal(err)
	}
	f := &fa{t: t, repo: cmstest.New(), now: time.Date(2026, 12, 25, 10, 0, 0, 0, time.UTC)}
	f.Service = cms.NewService(f.repo, f.repo, f.repo, keys, slog.New(slog.NewTextHandler(io.Discard, nil)))
	f.SetClock(func() time.Time { return f.now })
	if err := f.CreateUser(context.Background(), nil, faEmail, faPW, cms.RoleContentEditor); err != nil {
		t.Fatal(err)
	}
	u, _ := f.repo.UserByEmail(context.Background(), faEmail)
	f.id = u.ID
	return f
}

// start gives the e-mail and the password and opens the set-up.
func (f *fa) start() (token string, secret []byte) {
	f.t.Helper()
	s, err := f.StartLogin(context.Background(), faEmail, faPW, faIP)
	if err != nil || s.Token == "" {
		f.t.Fatalf("no set-up: %+v %v", s, err)
	}
	v, err := f.OpenEnrolment(context.Background(), s.Token)
	if err != nil {
		f.t.Fatal(err)
	}
	secret, err = auth.ParseSecret(v.Secret)
	if err != nil {
		f.t.Fatal(err)
	}
	return s.Token, secret
}

func (f *fa) login(code string) error {
	_, err := f.Login(context.Background(), faEmail, faPW, code, faIP)
	return err
}

func (f *fa) enrolled() (secret []byte, codes []string) {
	f.t.Helper()
	token, secret := f.start()
	_, codes, err := f.ConfirmEnrolment(context.Background(), token, auth.TOTPCode(secret, f.now), faIP)
	if err != nil {
		f.t.Fatal(err)
	}
	return secret, codes
}

func (f *fa) action(name string) (n int) {
	for _, e := range f.repo.AuditLog {
		if e.Action == name {
			n++
		}
	}
	return n
}

func TestFirstLogin(t *testing.T) {
	f, ctx := newFA(t), context.Background()
	if err := f.login("000000"); !errors.Is(err, cms.ErrInvalidCredentials) {
		t.Errorf("a pending account signs in: %v", err)
	}
	token, secret := f.start()
	if _, _, err := f.ConfirmEnrolment(ctx, token, "000000", faIP); !errors.Is(err, cms.ErrInvalidCredentials) {
		t.Errorf("a wrong code: %v", err)
	}
	// The set-up token is no session.
	if _, err := f.Authenticate(ctx, token, faIP); !errors.Is(err, cms.ErrNoSession) {
		t.Errorf("the set-up opens the CMS: %v", err)
	}
	if v, err := f.OpenEnrolment(ctx, token); err != nil || v.Secret != auth.SecretString(secret) || !strings.HasPrefix(v.URI, "otpauth://totp/goycheashig.az:leyla@test.az?") || strings.Contains(v.URI, "+") {
		t.Errorf("after a reload: %+v %v", v, err)
	}
	res, codes, err := f.ConfirmEnrolment(ctx, token, auth.TOTPCode(secret, f.now), faIP)
	if err != nil || len(codes) != cms.RecoveryCodes {
		t.Fatalf("%v, %d codes", err, len(codes))
	}
	if p, err := f.Authenticate(ctx, res.Token, faIP); err != nil || p.Email != faEmail {
		t.Errorf("not signed in after the set-up: %v", err)
	}
	if _, _, err := f.ConfirmEnrolment(ctx, token, auth.TOTPCode(secret, f.now), faIP); !errors.Is(err, cms.ErrNoSession) {
		t.Errorf("a second time: %v", err)
	}
	if err := f.login(auth.TOTPCode(secret, f.now)); !errors.Is(err, cms.ErrInvalidCredentials) {
		t.Errorf("the first code again: %v", err)
	}
	f.now = f.now.Add(30 * time.Second)
	if err := f.login(auth.TOTPCode(secret, f.now)); err != nil {
		t.Errorf("the next code: %v", err)
	}
	if s, err := f.StartLogin(ctx, faEmail, faPW, faIP); err != nil || s.Token != "" {
		t.Errorf("a second set-up of a ready account: %+v %v", s, err)
	}
}

func TestEnrolmentEnds(t *testing.T) {
	ctx := context.Background()
	f := newFA(t)
	token, secret := f.start()
	f.now = f.now.Add(cms.EnrolTTL)
	if _, err := f.OpenEnrolment(ctx, token); !errors.Is(err, cms.ErrNoSession) {
		t.Errorf("after 15 minutes: %v", err)
	}
	if _, _, err := f.ConfirmEnrolment(ctx, token, auth.TOTPCode(secret, f.now), faIP); !errors.Is(err, cms.ErrNoSession) {
		t.Errorf("after 15 minutes: %v", err)
	}
	old, _ := f.start()
	token, secret = f.start()
	if _, err := f.OpenEnrolment(ctx, old); !errors.Is(err, cms.ErrNoSession) {
		t.Errorf("the set-up of an earlier sign-in: %v", err)
	}
	for range 5 {
		_, _, _ = f.ConfirmEnrolment(ctx, token, "000000", faIP)
	}
	if _, _, err := f.ConfirmEnrolment(ctx, token, auth.TOTPCode(secret, f.now), faIP); !errors.Is(err, cms.ErrNoSession) {
		t.Errorf("after five wrong codes: %v", err)
	}
}

// Whatever is wrong, the first step answers the same; the passwords of a
// pending account cannot be tried without end.
func TestFirstStepTellsNothing(t *testing.T) {
	f, ctx := newFA(t), context.Background()
	if _, err := cmstest.WithTOTP(ctx, f.Service, f.repo, "hazir@test.az", faPW, cms.RoleContentEditor); err != nil {
		t.Fatal(err)
	}
	for _, x := range [][2]string{{"yox@test.az", faPW}, {"hazir@test.az", faPW}, {"hazir@test.az", "yanlis"}, {faEmail, "yanlis"}} {
		if s, err := f.StartLogin(ctx, x[0], x[1], faIP); err != nil || s != (cms.LoginStart{}) {
			t.Errorf("%v: %+v %v", x, s, err)
		}
	}
	for range 4 {
		if _, err := f.StartLogin(ctx, faEmail, "yanlis", faIP); err != nil {
			t.Fatal(err)
		}
	}
	if s, err := f.StartLogin(ctx, faEmail, faPW, faIP); err != nil || s.Token != "" {
		t.Errorf("not locked after five wrong passwords: %+v %v", s, err)
	}
	if err := f.repo.UpdateUser(ctx, f.id, cms.RoleContentEditor, false); err != nil {
		t.Fatal(err)
	}
	f.now = f.now.Add(2 * time.Hour)
	if s, _ := f.StartLogin(ctx, faEmail, faPW, faIP); s.Token != "" {
		t.Error("a closed account sets up two-factor")
	}
}

func TestCodeWindow(t *testing.T) {
	for off, want := range map[time.Duration]bool{-60: false, -30: true, 0: true, 30: true, 60: false} {
		f := newFA(t)
		secret, _ := f.enrolled()
		f.now = f.now.Add(10 * time.Minute)
		if err := f.login(auth.TOTPCode(secret, f.now.Add(off*time.Second))); (err == nil) != want {
			t.Errorf("a clock %d s off: %v", off, err)
		}
	}
}

// 24.12: after a reset the new code must work at once, whatever the old
// secret left behind: a later last step, a lock after five wrong codes.
func TestResetLeavesNothingBehind(t *testing.T) {
	f, ctx := newFA(t), context.Background()
	secret, codes := f.enrolled()
	res, err := f.Login(ctx, faEmail, faPW, codes[0], faIP)
	if err != nil {
		t.Fatal(err)
	}
	if err := f.repo.RecordSuccess(ctx, f.id, auth.TOTPStep(f.now)+100, f.now); err != nil {
		t.Fatal(err)
	}
	first := f.now
	if err := f.repo.RecordFailure(ctx, f.id, 9, first, ptr(f.now.Add(time.Hour))); err != nil {
		t.Fatal(err)
	}
	if err := f.ResetTOTP(ctx, nil, f.id); err != nil {
		t.Fatal(err)
	}
	if _, err := f.Authenticate(ctx, res.Token, faIP); !errors.Is(err, cms.ErrNoSession) {
		t.Errorf("still signed in: %v", err)
	}
	for _, code := range []string{auth.TOTPCode(secret, f.now), codes[1]} {
		if err := f.login(code); !errors.Is(err, cms.ErrInvalidCredentials) {
			t.Errorf("the old %q still works: %v", code, err)
		}
	}
	next, _ := f.enrolled()
	f.now = f.now.Add(30 * time.Second)
	if err := f.login(auth.TOTPCode(next, f.now)); err != nil {
		t.Errorf("the new phone: %v", err)
	}
	if f.action("totp_reset") != 1 || f.action("totp_enabled") != 2 {
		t.Error("the journal misses the reset or the set-up")
	}
}

func ptr[T any](v T) *T { return &v }

func TestResetByAdmin(t *testing.T) {
	f, ctx := newFA(t), context.Background()
	f.enrolled()
	boss := cms.Principal{UserID: "boss", Email: "boss@test.az", Role: cms.RoleSuperAdmin}
	if err := f.ResetTOTP(ctx, &cms.Principal{UserID: "x", Role: cms.RoleScienceEditor}, f.id); !errors.Is(err, cms.ErrForbidden) {
		t.Errorf("an editor resets another: %v", err)
	}
	if err := f.ResetTOTP(ctx, &cms.Principal{UserID: f.id, Role: cms.RoleSuperAdmin}, f.id); !errors.Is(err, cms.ErrForbidden) {
		t.Errorf("oneself: %v", err)
	}
	if err := f.ResetTOTP(ctx, &boss, f.id); err != nil {
		t.Fatal(err)
	}
	if u, _ := f.repo.UserByID(ctx, f.id); u.TOTPSealed != nil {
		t.Error("not pending")
	}
}

func TestRecoveryCodes(t *testing.T) {
	f, ctx := newFA(t), context.Background()
	secret, codes := f.enrolled()
	typed := " " + strings.ToLower(strings.Replace(codes[3], "-", " ", 1))
	if err := f.login(typed); err != nil {
		t.Errorf("typed as %q: %v", typed, err)
	}
	if err := f.login(codes[3]); !errors.Is(err, cms.ErrInvalidCredentials) {
		t.Errorf("twice: %v", err)
	}
	if _, err := f.Login(ctx, faEmail, "yanlis", codes[4], faIP); !errors.Is(err, cms.ErrInvalidCredentials) {
		t.Errorf("without the password: %v", err)
	}
	if err := f.login(codes[4]); err != nil {
		t.Errorf("a wrong password spent the code: %v", err)
	}
	if f.action("login_recovery") != 2 {
		t.Error("the journal misses the recovery codes")
	}
	p := cms.Principal{UserID: f.id, Email: faEmail, Role: cms.RoleContentEditor}
	if _, err := f.RenewRecoveryCodes(ctx, p, "000000"); !errors.As(err, new(cms.ValidationError)) {
		t.Errorf("new codes for a wrong code: %v", err)
	}
	f.now = f.now.Add(30 * time.Second)
	next, err := f.RenewRecoveryCodes(ctx, p, auth.TOTPCode(secret, f.now))
	if err != nil || len(next) != cms.RecoveryCodes {
		t.Fatalf("%v %d", err, len(next))
	}
	if err := f.login(codes[5]); !errors.Is(err, cms.ErrInvalidCredentials) {
		t.Errorf("an old code after the renewal: %v", err)
	}
	if err := f.login(next[0]); err != nil {
		t.Errorf("a new code: %v", err)
	}
	seen := map[string]bool{}
	for _, c := range append(codes, next...) {
		if len(c) != 11 || c[5] != '-' || seen[c] {
			t.Errorf("code %q", c)
		}
		seen[c] = true
	}
}
