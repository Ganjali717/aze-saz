package cms

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
)

// Two-factor set-up at the first sign-in (Ganjali 25.12). An account without
// an authenticator is «pending»: its password opens a set-up of 15 minutes
// and nothing else. The secret is shown in the editor's own browser only.

const (
	// EnrolTTL is how long a started set-up lasts.
	EnrolTTL = 15 * time.Minute
	// RecoveryCodes is how many codes an editor gets.
	RecoveryCodes = 10

	maxEnrolFailures = 5
	totpIssuer       = "goycheashig.az"
)

// Enrolment is a started set-up as stored.
type Enrolment struct {
	TokenHash  []byte
	UserID     string
	TOTPSealed []byte
	Failures   int
	CreatedAt  time.Time
	ExpiresAt  time.Time
}

// SecondFactor stores set-ups and recovery codes.
type SecondFactor interface {
	AddEnrolment(ctx context.Context, e Enrolment) error // earlier ones of the user go
	Enrolment(ctx context.Context, tokenHash []byte) (Enrolment, error)
	EnrolmentFailed(ctx context.Context, tokenHash []byte) error
	// ConfirmEnrolment gives the account the secret of the set-up and new
	// recovery codes, all or nothing. ErrNotFound: the set-up is gone or the
	// account has an authenticator already.
	ConfirmEnrolment(ctx context.Context, tokenHash []byte, step int64, codes [][]byte, at time.Time) error
	SetRecoveryCodes(ctx context.Context, userID string, codes [][]byte) error
	// UseRecoveryCode reports whether the code was good; it is not any more.
	UseRecoveryCode(ctx context.Context, userID string, code []byte, at time.Time) (bool, error)
	RecoveryCodesLeft(ctx context.Context, userID string) (int, error)
}

// secondFactor checks a six-digit code or a recovery code (which spends it;
// its step is 0).
func (s *Service) secondFactor(ctx context.Context, u User, code string, now time.Time) (ok bool, step int64, recovery bool, err error) {
	if n := auth.NormalRecovery(code); len(n) == auth.RecoveryLen {
		ok, err := s.acc.UseRecoveryCode(ctx, u.ID, s.keys.RecoveryHash(u.ID, n), now)
		return ok, 0, true, err
	}
	secret, err := s.keys.Open(u.TOTPSealed)
	if err != nil {
		return false, 0, false, fmt.Errorf("cms: open totp secret: %w", err)
	}
	step, ok = auth.VerifyTOTP(secret, code, now, u.TOTPLastStep)
	return ok, step, false, nil
}

// LoginStart is the answer to an e-mail and a password.
type LoginStart struct {
	// Token opens the set-up of the authenticator; "" = ask for the code.
	Token   string
	Expires time.Time
}

// StartLogin looks whether the account has yet to set up its authenticator.
// Everybody else gets the same answer, «ask for the code», whether the
// account exists, is locked or the password is wrong: Login decides that.
// Wrong passwords of a pending account count here, because its right one
// opens something.
func (s *Service) StartLogin(ctx context.Context, email, password, ip string) (LoginStart, error) {
	now := s.now()
	ipKey := s.keys.IPKey(ip)
	if th, err := s.acc.Throttle(ctx, ipKey); err == nil && th.LockedUntil != nil && now.Before(*th.LockedUntil) {
		return LoginStart{}, ErrLocked
	}
	u, err := s.acc.UserByEmail(ctx, email)
	if err != nil && !errors.Is(err, ErrNotFound) {
		return LoginStart{}, err
	}
	known := err == nil
	hash := ""
	if known {
		hash = u.PasswordHash
	}
	right := auth.VerifyPassword(hash, password) // runs even for unknown users (timing)
	if !known || u.TOTPSealed != nil || !u.Active || (u.IsDemo && !s.demoLogin) ||
		(u.LockedUntil != nil && now.Before(*u.LockedUntil)) {
		return LoginStart{}, nil
	}
	if !right {
		return LoginStart{}, s.failAccount(ctx, u, ipKey, now)
	}
	token, err := auth.NewToken()
	if err != nil {
		return LoginStart{}, err
	}
	sealed, _, err := s.NewUserSecret()
	if err != nil {
		return LoginStart{}, err
	}
	e := Enrolment{TokenHash: auth.TokenHash(token), UserID: u.ID, TOTPSealed: sealed, CreatedAt: now, ExpiresAt: now.Add(EnrolTTL)}
	if err := s.acc.AddEnrolment(ctx, e); err != nil {
		return LoginStart{}, err
	}
	s.audit(ctx, AuditEntry{ActorID: u.ID, ActorEmail: u.Email, Action: "totp_started", IPKey: ipKey, EntityKind: "user", EntityID: u.ID})
	return LoginStart{Token: token, Expires: e.ExpiresAt}, nil
}

// enrolment finds a set-up that may go on; ErrNoSession: sign in again.
func (s *Service) enrolment(ctx context.Context, token string) (Enrolment, User, error) {
	if token == "" || len(token) > 200 {
		return Enrolment{}, User{}, ErrNoSession
	}
	e, err := s.acc.Enrolment(ctx, auth.TokenHash(token))
	if errors.Is(err, ErrNotFound) {
		return Enrolment{}, User{}, ErrNoSession
	}
	if err != nil {
		return Enrolment{}, User{}, err
	}
	u, err := s.acc.UserByID(ctx, e.UserID)
	if err != nil {
		return Enrolment{}, User{}, err
	}
	if e.Failures >= maxEnrolFailures || !s.now().Before(e.ExpiresAt) || !u.Active || u.TOTPSealed != nil {
		return Enrolment{}, User{}, ErrNoSession
	}
	return e, u, nil
}

// EnrolView is what the editor needs to set up the app.
type EnrolView struct {
	Email     string    `json:"email"`
	Secret    string    `json:"secret"`
	URI       string    `json:"uri"`
	ExpiresAt time.Time `json:"expiresAt"`
}

// OpenEnrolment shows the key; reloading the page shows the same one.
func (s *Service) OpenEnrolment(ctx context.Context, token string) (EnrolView, error) {
	e, u, err := s.enrolment(ctx, token)
	if err != nil {
		return EnrolView{}, err
	}
	secret, err := s.keys.Open(e.TOTPSealed)
	if err != nil {
		return EnrolView{}, err
	}
	return EnrolView{Email: u.Email, Secret: auth.SecretString(secret), URI: auth.OTPAuthURI(totpIssuer, u.Email, secret), ExpiresAt: e.ExpiresAt}, nil
}

// ConfirmEnrolment takes the first code of the app: from now on the account
// has two factors, and the editor is signed in. The recovery codes are
// returned once.
func (s *Service) ConfirmEnrolment(ctx context.Context, token, code, ip string) (LoginResult, []string, error) {
	e, u, err := s.enrolment(ctx, token)
	if err != nil {
		return LoginResult{}, nil, err
	}
	secret, err := s.keys.Open(e.TOTPSealed)
	if err != nil {
		return LoginResult{}, nil, err
	}
	now, ipKey := s.now(), s.keys.IPKey(ip)
	step, ok := auth.VerifyTOTP(secret, code, now, 0)
	if !ok {
		if err := s.acc.EnrolmentFailed(ctx, e.TokenHash); err != nil {
			return LoginResult{}, nil, err
		}
		s.audit(ctx, AuditEntry{ActorID: u.ID, ActorEmail: u.Email, Action: "totp_failed", IPKey: ipKey, EntityKind: "user", EntityID: u.ID})
		return LoginResult{}, nil, ErrInvalidCredentials
	}
	codes, hashes, err := s.recoveryCodes(u.ID)
	if err != nil {
		return LoginResult{}, nil, err
	}
	if err := s.acc.ConfirmEnrolment(ctx, e.TokenHash, step, hashes, now); err != nil {
		if errors.Is(err, ErrNotFound) {
			err = ErrNoSession
		}
		return LoginResult{}, nil, err
	}
	if err := s.acc.Audit(ctx, AuditEntry{ActorID: u.ID, ActorEmail: u.Email, Action: "totp_enabled", IPKey: ipKey, EntityKind: "user", EntityID: u.ID}); err != nil {
		return LoginResult{}, nil, err
	}
	res, err := s.openSession(ctx, u, ipKey, now)
	return res, codes, err
}

func (s *Service) recoveryCodes(userID string) (codes []string, hashes [][]byte, err error) {
	for range RecoveryCodes {
		c, err := auth.NewRecoveryCode()
		if err != nil {
			return nil, nil, err
		}
		codes, hashes = append(codes, c), append(hashes, s.keys.RecoveryHash(userID, c))
	}
	return codes, hashes, nil
}

func (s *Service) newRecoveryCodes(ctx context.Context, userID string) ([]string, error) {
	codes, hashes, err := s.recoveryCodes(userID)
	if err != nil {
		return nil, err
	}
	return codes, s.acc.SetRecoveryCodes(ctx, userID, hashes)
}

// RenewRecoveryCodes gives the signed-in editor new codes for a code of the
// app; the old ones stop working. A wrong code counts like a failed sign-in.
func (s *Service) RenewRecoveryCodes(ctx context.Context, p Principal, code string) ([]string, error) {
	u, err := s.acc.UserByID(ctx, p.UserID)
	if err != nil {
		return nil, err
	}
	now := s.now()
	if u.LockedUntil != nil && now.Before(*u.LockedUntil) {
		return nil, ErrLocked
	}
	secret, err := s.keys.Open(u.TOTPSealed)
	if err != nil {
		return nil, err
	}
	step, ok := auth.VerifyTOTP(secret, code, now, u.TOTPLastStep)
	if !ok {
		if err := s.fail(ctx, u, true, p.IPKey, now); err != nil {
			return nil, err
		}
		return nil, ValidationError{"the code is wrong"}
	}
	last := now
	if u.LastLoginAt != nil {
		last = *u.LastLoginAt // not a sign-in, only a spent code
	}
	if err := s.acc.RecordSuccess(ctx, u.ID, step, last); err != nil {
		return nil, err
	}
	codes, err := s.newRecoveryCodes(ctx, u.ID)
	if err != nil {
		return nil, err
	}
	return codes, s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "totp_recovery_renewed", EntityKind: "user", EntityID: p.UserID})
}

// ResetTOTP makes an editor set up the authenticator anew at the next
// sign-in: the old secret, the recovery codes and every session end now.
// actor nil: the CLI.
func (s *Service) ResetTOTP(ctx context.Context, actor *Principal, userID string) error {
	e := AuditEntry{ActorEmail: "cli", Action: "totp_reset", EntityKind: "user", EntityID: userID}
	if actor != nil {
		if err := Require(*actor, ActUsers); err != nil {
			return err
		}
		if actor.UserID == userID {
			return ErrForbidden // one stolen session must not change the phone
		}
		e.ActorID, e.ActorEmail, e.IPKey = actor.UserID, actor.Email, actor.IPKey
	}
	u, err := s.acc.UserByID(ctx, userID)
	if err != nil {
		return err
	}
	if err := s.acc.SetTOTP(ctx, u.Email, nil); err != nil {
		return err
	}
	if err := s.acc.DeleteUserSessions(ctx, u.ID); err != nil {
		return err
	}
	e.Diff = map[string]any{"email": u.Email}
	s.notify(ctx, u.Email, letterTOTP)
	return s.acc.Audit(ctx, e)
}
