package cms

import (
	"context"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

// Submission is a public form entry (SECURITY.md §5a).
type Submission struct {
	ID           string    `json:"id"`
	Form         string    `json:"form"`
	Name         string    `json:"name"`
	Email        string    `json:"email"`
	Subject      string    `json:"subject"`
	MaterialType string    `json:"materialType"`
	Message      string    `json:"message"`
	Consent      bool      `json:"-"`
	Status       string    `json:"status"`
	CreatedAt    time.Time `json:"createdAt"`
	UpdatedAt    time.Time `json:"updatedAt"`
}

// Form names and inbox statuses.
const (
	FormMaterial = "material"
	FormContact  = "contact"
)

// SubmissionStatuses: yeni, baxılır, qəbul, rədd.
var SubmissionStatuses = []string{"yeni", "baxilir", "qebul", "redd"}

// Retention of submissions (SECURITY.md §5a).
const Retention = 365 * 24 * time.Hour

// Field limits (characters).
const (
	MaxName    = 120
	MaxEmail   = 254
	MaxSubject = 200
	MaxType    = 60
	MaxMessage = 5000
)

// Inbox stores submissions.
type Inbox interface {
	AddSubmission(ctx context.Context, s Submission) (string, error)
	Submissions(ctx context.Context, form, status string) ([]Submission, error)
	SetSubmissionStatus(ctx context.Context, id, status string) error // ErrNotFound
	DeleteSubmissionsBefore(ctx context.Context, t time.Time) (int, error)
}

// ValidateSubmission checks a public form entry. Messages never echo input.
func ValidateSubmission(s Submission) error {
	if s.Form != FormMaterial && s.Form != FormContact {
		return ValidationError{"unknown form"}
	}
	if !s.Consent {
		return ValidationError{"consent is required"}
	}
	for _, f := range []struct {
		v        string
		max      int
		required bool
		name     string
	}{
		{s.Name, MaxName, true, "name"}, {s.Email, MaxEmail, true, "email"}, {s.Subject, MaxSubject, false, "subject"},
		{s.MaterialType, MaxType, false, "materialType"}, {s.Message, MaxMessage, true, "message"},
	} {
		n := utf8.RuneCountInString(f.v)
		if f.required && strings.TrimSpace(f.v) == "" {
			return ValidationError{f.name + " is required"}
		}
		if n > f.max || !utf8.ValidString(f.v) {
			return ValidationError{f.name + " is too long"}
		}
	}
	if !validEmail(s.Email) {
		return ValidationError{"invalid e-mail"}
	}
	return nil
}

// Submit stores a validated public entry (no session; anti-spam is checked
// by the HTTP layer before this).
func (s *Service) Submit(ctx context.Context, sub Submission) error {
	if s.inbox == nil {
		return ErrUnavailable
	}
	if err := ValidateSubmission(sub); err != nil {
		return err
	}
	_, err := s.inbox.AddSubmission(ctx, sub)
	return err
}

// Submissions lists the inbox.
func (s *Service) Submissions(ctx context.Context, p Principal, form, status string) ([]Submission, error) {
	if err := Require(p, ActSubmissions); err != nil {
		return nil, err
	}
	if s.inbox == nil {
		return nil, ErrUnavailable
	}
	if form != "" && form != FormMaterial && form != FormContact {
		return nil, ValidationError{"unknown form"}
	}
	if status != "" && !slices.Contains(SubmissionStatuses, status) {
		return nil, ValidationError{"unknown status"}
	}
	return s.inbox.Submissions(ctx, form, status)
}

// SetSubmissionStatus triages an entry; the change is audited.
func (s *Service) SetSubmissionStatus(ctx context.Context, p Principal, id, status string) error {
	if err := Require(p, ActSubmissions); err != nil {
		return err
	}
	if s.inbox == nil {
		return ErrUnavailable
	}
	if !slices.Contains(SubmissionStatuses, status) {
		return ValidationError{"unknown status"}
	}
	if err := s.inbox.SetSubmissionStatus(ctx, id, status); err != nil {
		return err
	}
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "submission_status",
		EntityKind: "submission", EntityID: id, Diff: map[string]any{"status": status}})
}

// CleanupSubmissions deletes entries older than the retention period and
// writes only their number to the audit log.
func (s *Service) CleanupSubmissions(ctx context.Context) (int, error) {
	if s.inbox == nil {
		return 0, nil
	}
	n, err := s.inbox.DeleteSubmissionsBefore(ctx, s.now().Add(-Retention))
	if err != nil {
		return 0, err
	}
	if n > 0 {
		s.audit(ctx, AuditEntry{ActorEmail: "system", Action: "submissions_cleanup", Diff: map[string]any{"deleted": n}})
	}
	return n, nil
}
