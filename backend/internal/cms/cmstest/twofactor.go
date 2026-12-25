package cmstest

import (
	"context"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
)

type second struct {
	enrol map[string]cms.Enrolment
	codes map[string]map[string]bool // user → hash → still good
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
