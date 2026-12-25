package cms

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
)

// A forgotten password (Ganjali 25.12): a link by mail and the second factor
// together; the mailbox alone opens nothing.

const (
	// ResetTTL is how long a link works.
	ResetTTL = 30 * time.Minute

	resetsPerHour    = 3
	maxResetFailures = 5
	mailTimeout      = time.Minute
)

// Reset is a link as stored.
type Reset struct {
	TokenHash []byte
	UserID    string
	Failures  int
	CreatedAt time.Time
	ExpiresAt time.Time
	ClosedAt  *time.Time
}

// Resets stores the links.
type Resets interface {
	ResetsSince(ctx context.Context, userID string, since time.Time) (int, error)
	AddReset(ctx context.Context, r Reset) error // earlier open ones are closed
	Reset(ctx context.Context, tokenHash []byte) (Reset, error)
	ResetFailed(ctx context.Context, tokenHash []byte) error
	CloseResets(ctx context.Context, userID string, at time.Time) error
	// UseReset closes the link, sets the password and ends every session and
	// started set-up, all or nothing. ErrNotFound: used meanwhile.
	UseReset(ctx context.Context, tokenHash []byte, passwordHash string, at time.Time) error
}

// Mailer sends a letter of plain text.
type Mailer interface {
	Send(ctx context.Context, to, subject, text string) error
}

// SetMail turns letters on. site is the address of the portal in them.
func (s *Service) SetMail(m Mailer, site string) {
	s.mailer, s.mailSite = m, strings.TrimRight(site, "/")
}

// CanMail reports whether letters are sent.
func (s *Service) CanMail() bool { return s.mailer != nil }

// WaitMail waits for the letters that are on their way (shutdown, CLI, tests).
func (s *Service) WaitMail() { s.mails.Wait() }

// later does work whose length must not be seen in the answer.
func (s *Service) later(ctx context.Context, f func(ctx context.Context)) {
	ctx = context.WithoutCancel(ctx)
	s.mails.Go(func() {
		ctx, cancel := context.WithTimeout(ctx, mailTimeout)
		defer cancel()
		f(ctx)
	})
}

// notify tells an editor what happened to the account. A letter that cannot
// be sent stops nothing.
func (s *Service) notify(ctx context.Context, email string, l letter) {
	if s.mailer == nil {
		return
	}
	s.later(ctx, func(ctx context.Context) {
		subject, text := l.render(s.mailSite, "")
		if err := s.mailer.Send(ctx, email, subject, text); err != nil {
			s.logger.WarnContext(ctx, "letter not sent", "letter", l.name, "err", err)
		}
	})
}

// RequestReset sends the link if the address has an account. It returns at
// once and says nothing: neither the answer nor its time tells whether there
// is one. At most three letters an hour to one person.
func (s *Service) RequestReset(ctx context.Context, email, ip string) error {
	if s.mailer == nil {
		return ErrUnavailable
	}
	ipKey := s.keys.IPKey(ip)
	s.later(ctx, func(ctx context.Context) {
		if err := s.sendReset(ctx, email, ipKey); err != nil {
			s.logger.ErrorContext(ctx, "password reset not sent", "err", err)
		}
	})
	return nil
}

func (s *Service) sendReset(ctx context.Context, email, ipKey string) error {
	u, err := s.acc.UserByEmail(ctx, email)
	if errors.Is(err, ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	if !u.Active || (u.IsDemo && !s.demoLogin) {
		return nil
	}
	now := s.now()
	n, err := s.acc.ResetsSince(ctx, u.ID, now.Add(-time.Hour))
	if err != nil {
		return err
	}
	e := AuditEntry{ActorEmail: u.Email, IPKey: ipKey, Action: "password_reset_asked", EntityKind: "user", EntityID: u.ID}
	if n >= resetsPerHour {
		e.Action = "password_reset_limited"
		s.audit(ctx, e)
		return nil
	}
	token, err := auth.NewToken()
	if err != nil {
		return err
	}
	if err := s.acc.AddReset(ctx, Reset{TokenHash: auth.TokenHash(token), UserID: u.ID, CreatedAt: now, ExpiresAt: now.Add(ResetTTL)}); err != nil {
		return err
	}
	s.audit(ctx, e)
	// After «#»: browsers do not send that part, so no log has the token.
	subject, text := letterReset.render(s.mailSite, s.mailSite+"/cms/reset#"+token)
	return s.mailer.Send(ctx, u.Email, subject, text)
}

func (s *Service) reset(ctx context.Context, token string) (Reset, User, error) {
	if token == "" || len(token) > 200 {
		return Reset{}, User{}, errLink
	}
	r, err := s.acc.Reset(ctx, auth.TokenHash(token))
	if errors.Is(err, ErrNotFound) {
		return Reset{}, User{}, errLink
	}
	if err != nil {
		return Reset{}, User{}, err
	}
	u, err := s.acc.UserByID(ctx, r.UserID)
	if err != nil {
		return Reset{}, User{}, err
	}
	if r.ClosedAt != nil || r.Failures >= maxResetFailures || !s.now().Before(r.ExpiresAt) || !u.Active {
		return Reset{}, User{}, errLink
	}
	return r, u, nil
}

// ResetView is what the holder of a link sees.
type ResetView struct {
	Email string `json:"email"`
	// Code: the second factor is asked for; false when it is yet to be set up.
	Code bool `json:"code"`
}

// OpenReset shows whose password a link changes.
func (s *Service) OpenReset(ctx context.Context, token string) (ResetView, error) {
	_, u, err := s.reset(ctx, token)
	if err != nil {
		return ResetView{}, err
	}
	return ResetView{Email: u.Email, Code: u.TOTPSealed != nil}, nil
}

// UseReset sets the new password. An account with an authenticator needs its
// code or a recovery code; one without goes on to the set-up (LoginStart).
func (s *Service) UseReset(ctx context.Context, token, password, code, ip string) (LoginStart, error) {
	r, u, err := s.reset(ctx, token)
	if err != nil {
		return LoginStart{}, err
	}
	// First what the person can correct: it must not cost a recovery code.
	hash, err := auth.HashPassword(password)
	if err != nil {
		return LoginStart{}, ValidationError{err.Error()}
	}
	now, ipKey := s.now(), s.keys.IPKey(ip)
	e := AuditEntry{ActorID: u.ID, ActorEmail: u.Email, IPKey: ipKey, EntityKind: "user", EntityID: u.ID}
	if u.TOTPSealed != nil {
		ok, step, recovery, err := s.secondFactor(ctx, u, code, now)
		if err != nil {
			return LoginStart{}, err
		}
		if ok && !recovery {
			last := now
			if u.LastLoginAt != nil {
				last = *u.LastLoginAt // not a sign-in, only a spent code
			}
			if err := s.acc.RecordSuccess(ctx, u.ID, step, last); errors.Is(err, ErrNotFound) {
				ok = false
			} else if err != nil {
				return LoginStart{}, err
			}
		}
		if !ok {
			if err := s.acc.ResetFailed(ctx, r.TokenHash); err != nil {
				return LoginStart{}, err
			}
			e.Action = "password_reset_failed"
			s.audit(ctx, e)
			return LoginStart{}, ErrInvalidCredentials
		}
		e.Diff = map[string]any{"recovery": recovery}
	}
	if err := s.acc.UseReset(ctx, r.TokenHash, hash, now); err != nil {
		if errors.Is(err, ErrNotFound) {
			err = errLink
		}
		return LoginStart{}, err
	}
	e.Action = "password_reset"
	if err := s.acc.Audit(ctx, e); err != nil {
		return LoginStart{}, err
	}
	s.notify(ctx, u.Email, letterPassword)
	if u.TOTPSealed != nil {
		return LoginStart{}, nil
	}
	return s.StartLogin(ctx, u.Email, password, ip)
}
