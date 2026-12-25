package cmstest

import (
	"context"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
)

type second struct {
	enrol map[string]cms.Enrolment
	codes map[string]map[string]bool // user → hash → still good
	links []cms.Reset
}

// WithTOTP creates an editor whose authenticator is set up already and
// returns its secret.
func WithTOTP(ctx context.Context, svc *cms.Service, acc cms.Accounts, email, password string, role cms.Role) ([]byte, error) {
	if err := svc.CreateUser(ctx, nil, email, password, role); err != nil {
		return nil, err
	}
	sealed, plain, err := svc.NewUserSecret()
	if err != nil {
		return nil, err
	}
	return plain, acc.SetTOTP(ctx, email, sealed)
}

func (r *Repo) dropSecond(userID string) {
	delete(r.second.codes, userID)
	for k, e := range r.second.enrol {
		if e.UserID == userID {
			delete(r.second.enrol, k)
		}
	}
}

func (r *Repo) AddEnrolment(_ context.Context, e cms.Enrolment) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.dropSecond(e.UserID)
	r.second.enrol[string(e.TokenHash)] = e
	return nil
}

func (r *Repo) Enrolment(_ context.Context, h []byte) (cms.Enrolment, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	e, ok := r.second.enrol[string(h)]
	if !ok {
		return e, cms.ErrNotFound
	}
	return e, nil
}

func (r *Repo) EnrolmentFailed(_ context.Context, h []byte) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	e := r.second.enrol[string(h)]
	e.Failures++
	r.second.enrol[string(h)] = e
	return nil
}

func (r *Repo) ConfirmEnrolment(ctx context.Context, h []byte, step int64, codes [][]byte, at time.Time) error {
	r.mu.Lock()
	e, ok := r.second.enrol[string(h)]
	u := r.users[e.UserID]
	if !ok || u.TOTPSealed != nil {
		r.mu.Unlock()
		return cms.ErrNotFound
	}
	r.dropSecond(u.ID)
	u.TOTPSealed, u.TOTPLastStep, u.LastLoginAt = e.TOTPSealed, step, &at
	u.FailedLogins, u.FirstFailure, u.LockedUntil = 0, nil, nil
	r.users[u.ID] = u
	r.mu.Unlock()
	return r.SetRecoveryCodes(ctx, u.ID, codes)
}

func (r *Repo) SetRecoveryCodes(_ context.Context, userID string, codes [][]byte) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	m := map[string]bool{}
	for _, c := range codes {
		m[string(c)] = true
	}
	r.second.codes[userID] = m
	return nil
}

func (r *Repo) UseRecoveryCode(_ context.Context, userID string, code []byte, _ time.Time) (bool, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	good := r.second.codes[userID][string(code)]
	if good {
		r.second.codes[userID][string(code)] = false
	}
	return good, nil
}

func (r *Repo) RecoveryCodesLeft(_ context.Context, userID string) (n int, err error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, good := range r.second.codes[userID] {
		if good {
			n++
		}
	}
	return n, nil
}

func (r *Repo) ResetsSince(_ context.Context, userID string, since time.Time) (n int, err error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, l := range r.second.links {
		if l.UserID == userID && l.CreatedAt.After(since) {
			n++
		}
	}
	return n, nil
}

func (r *Repo) AddReset(ctx context.Context, l cms.Reset) error {
	_ = r.CloseResets(ctx, l.UserID, l.CreatedAt)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.second.links = append(r.second.links, l)
	return nil
}

func (r *Repo) Reset(_ context.Context, h []byte) (cms.Reset, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, l := range r.second.links {
		if string(l.TokenHash) == string(h) {
			return l, nil
		}
	}
	return cms.Reset{}, cms.ErrNotFound
}

func (r *Repo) ResetFailed(_ context.Context, h []byte) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for i := range r.second.links {
		if string(r.second.links[i].TokenHash) == string(h) {
			r.second.links[i].Failures++
		}
	}
	return nil
}

func (r *Repo) CloseResets(_ context.Context, userID string, at time.Time) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for i, l := range r.second.links {
		if l.UserID == userID && l.ClosedAt == nil {
			r.second.links[i].ClosedAt = &at
		}
	}
	return nil
}

func (r *Repo) UseReset(ctx context.Context, h []byte, passwordHash string, at time.Time) error {
	l, err := r.Reset(ctx, h)
	if err != nil || l.ClosedAt != nil {
		return cms.ErrNotFound
	}
	u, err := r.UserByID(ctx, l.UserID)
	if err != nil {
		return err
	}
	if err := r.SetPassword(ctx, u.Email, passwordHash); err != nil {
		return err
	}
	_ = r.CloseResets(ctx, l.UserID, at)
	return r.DeleteUserSessions(ctx, l.UserID)
}
