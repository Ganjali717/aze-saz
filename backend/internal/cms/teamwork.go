package cms

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// Comment is a note of one editor to the others. Never public.
type Comment struct {
	ID          string     `json:"id"`
	ParentID    *string    `json:"parentId"`
	AuthorID    string     `json:"authorId"`
	AuthorEmail string     `json:"authorEmail"`
	Field       string     `json:"field"` // the field it is about, "" = the item
	Quote       string     `json:"quote"` // the selected words
	Body        string     `json:"body"`
	ResolvedAt  *time.Time `json:"resolvedAt"`
	ResolvedBy  string     `json:"resolvedBy"`
	CreatedAt   time.Time  `json:"createdAt"`
	// Set where comments of several items are listed.
	Kind   domain.Kind `json:"kind,omitempty"`
	ItemID string      `json:"itemId,omitempty"`
}

// Plan is the hour an approved item is published by itself.
type Plan struct {
	At     time.Time `json:"at"`
	UserID string    `json:"-"`
	Email  string    `json:"email"`
}

// DuePlan is a plan whose hour has come.
type DuePlan struct {
	Ref domain.Ref
	Plan
}

// Teamwork stores comments and plans.
type Teamwork interface {
	Comments(ctx context.Context, ref domain.Ref) ([]Comment, error)
	AddComment(ctx context.Context, ref domain.Ref, c Comment, mentions []string) (string, error)
	Comment(ctx context.Context, id string) (domain.Ref, Comment, error) // ErrNotFound
	ResolveComment(ctx context.Context, id string, at *time.Time, by string) error
	DeleteComment(ctx context.Context, id string) error
	Mentions(ctx context.Context, userID string) ([]Comment, error)
	OpenComments(ctx context.Context, refs []domain.Ref) (map[domain.Ref]int, error)
	Plan(ctx context.Context, ref domain.Ref) (*Plan, error) // nil: none
	PutPlan(ctx context.Context, ref domain.Ref, at time.Time, userID string) error
	DropPlan(ctx context.Context, ref domain.Ref) error
	DuePlans(ctx context.Context, now time.Time) ([]DuePlan, error)
}

// SetTeamwork turns on comments, presence and planned publishing.
func (s *Service) SetTeamwork(t Teamwork) { s.team = t }

// hereFor is how long an editor counts as present after the last sign; the
// editor asks every 20 seconds.
const hereFor = 45 * time.Second

// presence remembers who has which item open. In memory: there is one API
// process, and a restart only empties it for some seconds.
type presence struct {
	mu   sync.Mutex
	seen map[domain.Ref]map[string]time.Time // e-mail → last sign
}

// mark notes the editor and returns the others who are there.
func (h *presence) mark(ref domain.Ref, email string, now time.Time) []string {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.seen == nil {
		h.seen = map[domain.Ref]map[string]time.Time{}
	}
	for r, who := range h.seen {
		for e, at := range who {
			if now.Sub(at) > hereFor {
				delete(who, e)
			}
		}
		if len(who) == 0 {
			delete(h.seen, r)
		}
	}
	if h.seen[ref] == nil {
		h.seen[ref] = map[string]time.Time{}
	}
	h.seen[ref][email] = now
	others := []string{}
	for e := range h.seen[ref] {
		if e != email {
			others = append(others, e)
		}
	}
	slices.Sort(others)
	return others
}

// ItemTeam is what the editor asks for while an item is open.
type ItemTeam struct {
	Comments []Comment `json:"comments"`
	Here     []string  `json:"here"` // the other editors with the item open
	Plan     *Plan     `json:"plan"`
}

func (s *Service) teamOK(p Principal, act Action) error {
	if s.team == nil {
		return ErrUnavailable
	}
	return Require(p, act)
}

func (s *Service) known(ctx context.Context, ref domain.Ref) error {
	if !slices.Contains(EditableKinds, ref.Kind) {
		return ErrNotFound
	}
	have, err := s.content.Exists(ctx, []domain.Ref{ref})
	if err == nil && !have[ref] {
		return ErrNotFound
	}
	return err
}

// Team returns the comments, the plan and who else is here, and marks the
// editor as present.
func (s *Service) Team(ctx context.Context, p Principal, ref domain.Ref) (ItemTeam, error) {
	if err := s.teamOK(p, ActRead); err != nil {
		return ItemTeam{}, err
	}
	if err := s.known(ctx, ref); err != nil {
		return ItemTeam{}, err
	}
	out := ItemTeam{Here: s.here.mark(ref, p.Email, s.now())}
	var err error
	if out.Comments, err = s.team.Comments(ctx, ref); err != nil {
		return ItemTeam{}, err
	}
	out.Plan, err = s.team.Plan(ctx, ref)
	return out, err
}

const (
	maxComment = 2000
	maxQuote   = 300
)

var (
	mentionRe = regexp.MustCompile(`(?:^|[\s(])@([A-Za-z0-9._-]{2,64})`)
	fieldRe   = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9.]{0,59}$`)
)

// AddComment writes a comment or a reply. «@nigar.m» names a colleague by
// the part of the e-mail before the @: they see it on their board.
func (s *Service) AddComment(ctx context.Context, p Principal, ref domain.Ref, c Comment) (Comment, error) {
	if err := s.teamOK(p, ActRead); err != nil {
		return Comment{}, err
	}
	if err := s.known(ctx, ref); err != nil {
		return Comment{}, err
	}
	c.Body, c.Quote = strings.TrimSpace(c.Body), strings.TrimSpace(c.Quote)
	if n := utf8.RuneCountInString(c.Body); n == 0 || n > maxComment {
		return Comment{}, ValidationError{fmt.Sprintf("comment: 1–%d characters", maxComment)}
	}
	if utf8.RuneCountInString(c.Quote) > maxQuote || (c.Field != "" && !fieldRe.MatchString(c.Field)) {
		return Comment{}, ValidationError{"invalid query"}
	}
	if c.ParentID != nil {
		if !uuidRe.MatchString(*c.ParentID) {
			return Comment{}, ErrNotFound
		}
		at, parent, err := s.team.Comment(ctx, *c.ParentID)
		if err != nil {
			return Comment{}, err
		}
		// Replies are one level deep, on the same item.
		if at != ref || parent.ParentID != nil {
			return Comment{}, ErrNotFound
		}
	}
	mentions := []string{}
	if names := mentionRe.FindAllStringSubmatch(c.Body, 20); len(names) > 0 {
		users, err := s.acc.ListUsers(ctx)
		if err != nil {
			return Comment{}, err
		}
		for _, m := range names {
			want := strings.ToLower(strings.TrimRight(m[1], "."))
			for _, u := range users {
				if name, _, _ := strings.Cut(strings.ToLower(u.Email), "@"); u.Active && name == want && !slices.Contains(mentions, u.ID) {
					mentions = append(mentions, u.ID)
				}
			}
		}
	}
	c.AuthorID, c.AuthorEmail, c.CreatedAt = p.UserID, p.Email, s.now()
	c.ResolvedAt, c.ResolvedBy = nil, ""
	var err error
	if c.ID, err = s.team.AddComment(ctx, ref, c, mentions); err != nil {
		return Comment{}, err
	}
	return c, s.auditItem(ctx, p, "comment_added", ref, map[string]any{"comment": c.Body})
}

// ResolveComment closes a comment with its replies, or opens it again.
func (s *Service) ResolveComment(ctx context.Context, p Principal, id string, done bool) error {
	ref, c, err := s.comment(ctx, p, id)
	if err != nil {
		return err
	}
	if c.ParentID != nil {
		return ErrNotFound
	}
	action, at, by := "comment_reopened", (*time.Time)(nil), ""
	if done {
		now := s.now()
		action, at, by = "comment_resolved", &now, p.Email
	}
	if err := s.team.ResolveComment(ctx, id, at, by); err != nil {
		return err
	}
	return s.auditItem(ctx, p, action, ref, nil)
}

// DeleteComment removes one's own comment; a super admin removes any.
func (s *Service) DeleteComment(ctx context.Context, p Principal, id string) error {
	ref, c, err := s.comment(ctx, p, id)
	if err != nil {
		return err
	}
	if c.AuthorID != p.UserID && p.Role != RoleSuperAdmin {
		return ErrForbidden
	}
	if err := s.team.DeleteComment(ctx, id); err != nil {
		return err
	}
	return s.auditItem(ctx, p, "comment_deleted", ref, nil)
}

func (s *Service) comment(ctx context.Context, p Principal, id string) (domain.Ref, Comment, error) {
	if err := s.teamOK(p, ActRead); err != nil {
		return domain.Ref{}, Comment{}, err
	}
	if !uuidRe.MatchString(id) {
		return domain.Ref{}, Comment{}, ErrNotFound
	}
	return s.team.Comment(ctx, id)
}

// Mentions lists the open comments that name the editor.
func (s *Service) Mentions(ctx context.Context, p Principal) ([]Comment, error) {
	if err := s.teamOK(p, ActRead); err != nil {
		return nil, err
	}
	return s.team.Mentions(ctx, p.UserID)
}

// SetPlan sets the hour an approved item goes out by itself; nil cancels.
func (s *Service) SetPlan(ctx context.Context, p Principal, ref domain.Ref, at *time.Time) error {
	if err := s.teamOK(p, ActPublish); err != nil {
		return err
	}
	doc, err := s.content.Get(ctx, ref.Kind, ref.ID)
	if err != nil {
		return err
	}
	old, err := s.team.Plan(ctx, ref)
	if err != nil {
		return err
	}
	var was any
	if old != nil {
		was = old.At
	}
	if at == nil {
		if old == nil {
			return nil
		}
		if err := s.team.DropPlan(ctx, ref); err != nil {
			return err
		}
		return s.auditItem(ctx, p, "plan_dropped", ref, map[string]any{"publishAt": []any{was, nil}})
	}
	if doc.Workflow != domain.WfApproved {
		return ValidationError{"plan: only an approved item"}
	}
	if !at.After(s.now()) || at.After(s.now().AddDate(1, 0, 0)) {
		return ValidationError{"plan: a time within the next year"}
	}
	if err := ReadyToPublish(doc); err != nil {
		return err
	}
	if err := s.team.PutPlan(ctx, ref, *at, p.UserID); err != nil {
		return err
	}
	return s.auditItem(ctx, p, "planned", ref, map[string]any{"publishAt": []any{was, *at}})
}

// PublishDue publishes the approved items whose hour has come and returns
// how many went out. A plan that cannot be kept (the item went back, the
// editor lost the right) is dropped and noted in the journal.
func (s *Service) PublishDue(ctx context.Context) (int, error) {
	if s.team == nil {
		return 0, nil
	}
	due, err := s.team.DuePlans(ctx, s.now())
	if err != nil {
		return 0, err
	}
	n := 0
	for _, d := range due {
		p := Principal{UserID: d.UserID}
		err := func() error {
			u, err := s.acc.UserByID(ctx, d.UserID)
			if err != nil {
				return err
			}
			p.Email, p.Role = u.Email, u.Role
			if !u.Active {
				return ErrForbidden
			}
			doc, err := s.content.Get(ctx, d.Ref.Kind, d.Ref.ID)
			if err != nil {
				return err
			}
			if doc.Workflow != domain.WfApproved {
				return ValidationError{"plan: only an approved item"}
			}
			_, err = s.Transition(ctx, p, d.Ref.Kind, d.Ref.ID, domain.WfPublished)
			return err
		}()
		if err == nil {
			n++ // Transition took the plan away
			continue
		}
		var ve ValidationError
		if !errors.As(err, &ve) && !errors.Is(err, ErrForbidden) && !errors.Is(err, ErrNotFound) {
			return n, err // the database: tried again in a minute
		}
		if err := s.team.DropPlan(ctx, d.Ref); err != nil {
			return n, err
		}
		if err := s.auditItem(ctx, p, "plan_failed", d.Ref, map[string]any{"publishAt": []any{d.At, nil}}); err != nil {
			return n, err
		}
	}
	return n, nil
}

func (s *Service) auditItem(ctx context.Context, p Principal, action string, ref domain.Ref, diff map[string]any) error {
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: action,
		EntityKind: string(ref.Kind), EntityID: ref.ID, Diff: diff})
}
