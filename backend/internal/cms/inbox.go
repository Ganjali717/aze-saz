package cms

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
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
	// Files the sender attached: drafts of the media library.
	Files []SubmissionFile `json:"files"`
	// DraftKind and DraftID name the draft an editor made of it.
	DraftKind string `json:"draftKind,omitempty"`
	DraftID   string `json:"draftId,omitempty"`
}

// SubmissionFile is an attached file with the state of its check.
type SubmissionFile struct {
	MediaID string `json:"mediaId"`
	Name    string `json:"name"`
	Kind    string `json:"kind"`
	Status  string `json:"status"` // queued, processing, scanning, ready, failed
	Scan    string `json:"scan"`   // clean, too_large
}

// InboxFiles is what an inbox with files needs besides (PostgreSQL).
type InboxFiles interface {
	Submission(ctx context.Context, id string) (Submission, error) // ErrNotFound
	AddSubmissionFile(ctx context.Context, id, mediaID, name string) error
	SetSubmissionDraft(ctx context.Context, id, kind, draftID string) error
}

// Form names and inbox statuses.
const (
	FormMaterial = "material"
	FormContact  = "contact"
)

// SubmissionStatuses: yeni, baxılır, cavablandı, qəbul, rədd.
var SubmissionStatuses = []string{"yeni", "baxilir", "cavab", "qebul", "redd"}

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
	Submissions(ctx context.Context, form, status string, pg Paging) ([]Submission, error)
	CountSubmissions(ctx context.Context, form, status string) (int, error)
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
func (s *Service) Submit(ctx context.Context, sub Submission) (string, error) {
	if s.inbox == nil {
		return "", ErrUnavailable
	}
	if err := ValidateSubmission(sub); err != nil {
		return "", err
	}
	return s.inbox.AddSubmission(ctx, sub)
}

// visitor is who a file from the site is saved by: it can make drafts of
// media and nothing else.
var visitor = Principal{Email: "sayt", Role: RoleMediaArchivist}

// AttachFile makes the media draft of a sent file. Its rights are unknown,
// so it is not public whatever happens next.
func (s *Service) AttachFile(ctx context.Context, submissionID, name string, typ media.Type) (string, error) {
	in, ok := s.inbox.(InboxFiles)
	if !ok {
		return "", ErrUnavailable
	}
	doc, err := s.DraftFromFile(ctx, visitor, name, typ)
	if err != nil {
		return "", err
	}
	if r := []rune(name); len(r) > 255 {
		name = string(r[:255])
	}
	return doc.ID, in.AddSubmissionFile(ctx, submissionID, doc.ID, name)
}

// draftKinds are what an entry can become.
var draftKinds = []domain.Kind{domain.KindAshiq, domain.KindHava, domain.KindPoem, domain.KindPublication, domain.KindArchive, domain.KindNews, domain.KindMedia}

// DraftFromSubmission makes a draft of an entry: its subject is the title
// and what the sender wrote is a comment for the team. The address of the
// sender stays in the inbox.
func (s *Service) DraftFromSubmission(ctx context.Context, p Principal, id string, kind domain.Kind) (ItemDoc, error) {
	if err := Require(p, ActSubmissions); err != nil {
		return ItemDoc{}, err
	}
	in, ok := s.inbox.(InboxFiles)
	if !ok {
		return ItemDoc{}, ErrUnavailable
	}
	if !slices.Contains(draftKinds, kind) {
		return ItemDoc{}, ValidationError{"unknown kind"}
	}
	sub, err := in.Submission(ctx, id)
	if err != nil {
		return ItemDoc{}, err
	}
	if sub.DraftID != "" {
		return ItemDoc{}, ErrConflict
	}
	title := sub.Subject
	if title == "" {
		title = sub.MaterialType
	}
	if title == "" {
		title = "Adsız müraciət"
	}
	doc, err := s.newDraft(ctx, p, kind, title, func(f map[string]any) {
		if kind == domain.KindMedia {
			f["kind"] = domain.MediaDocument
		}
	})
	if err != nil {
		return ItemDoc{}, err
	}
	if s.team != nil {
		text := []rune(sub.Name + " (saytdan):\n" + sub.Message)
		if _, err := s.AddComment(ctx, p, domain.Ref{Kind: kind, ID: doc.ID}, Comment{Body: string(text[:min(len(text), maxComment)])}); err != nil {
			return ItemDoc{}, err
		}
	}
	if err := in.SetSubmissionDraft(ctx, id, string(kind), doc.ID); err != nil {
		return ItemDoc{}, err
	}
	return doc, s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "submission_draft",
		EntityKind: "submission", EntityID: id, Diff: map[string]any{"draft": string(kind) + "/" + doc.ID}})
}

// SubmissionPage is a page of the inbox and how many new entries there are.
type SubmissionPage struct {
	PageOf[Submission]
	Fresh int `json:"fresh"`
}

// Submissions lists the inbox.
func (s *Service) Submissions(ctx context.Context, p Principal, form, status string, pg Paging) (SubmissionPage, error) {
	if err := Require(p, ActSubmissions); err != nil {
		return SubmissionPage{}, err
	}
	if s.inbox == nil {
		return SubmissionPage{}, ErrUnavailable
	}
	if form != "" && form != FormMaterial && form != FormContact {
		return SubmissionPage{}, ValidationError{"unknown form"}
	}
	if status != "" && !slices.Contains(SubmissionStatuses, status) {
		return SubmissionPage{}, ValidationError{"unknown status"}
	}
	items, err := s.inbox.Submissions(ctx, form, status, pg)
	if err != nil {
		return SubmissionPage{}, err
	}
	total, err := s.inbox.CountSubmissions(ctx, form, status)
	if err != nil {
		return SubmissionPage{}, err
	}
	fresh, err := s.inbox.CountSubmissions(ctx, "", SubmissionStatuses[0])
	return SubmissionPage{PageOf: pageOf(items, total, pg), Fresh: fresh}, err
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
	if status == "redd" {
		if err := s.dropFiles(ctx, p, id); err != nil {
			return err
		}
	}
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "submission_status",
		EntityKind: "submission", EntityID: id, Diff: map[string]any{"status": status}})
}

// dropFiles puts the files of a rejected entry into the trash, where they
// can be brought back like anything else. Whoever may reject an entry may do
// this for its files, and only for those nobody has worked on.
func (s *Service) dropFiles(ctx context.Context, p Principal, id string) error {
	in, ok := s.inbox.(InboxFiles)
	if !ok || s.hist == nil {
		return nil
	}
	sub, err := in.Submission(ctx, id)
	if err != nil {
		return err
	}
	mover := p
	mover.Role = RoleScienceEditor
	for _, f := range sub.Files {
		doc, err := s.content.Get(ctx, domain.KindMedia, f.MediaID)
		if errors.Is(err, ErrNotFound) {
			continue // in the trash already
		}
		if err != nil {
			return err
		}
		if doc.Workflow != domain.WfDraft {
			continue
		}
		if err := s.Delete(ctx, mover, domain.KindMedia, f.MediaID); err != nil {
			return err
		}
	}
	return nil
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
