// Package cmstest is an in-memory implementation of the CMS storage for
// tests of package cms and of the HTTP layer.
package cmstest

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
)

// Repo implements cms.Accounts, cms.Content and cms.Inbox in memory.
type Repo struct {
	mu        sync.Mutex
	users     map[string]cms.User
	sessions  map[string]cms.SessionRow
	second    second
	throttle  map[string]cms.Throttle
	AuditLog  []cms.AuditEntry
	items     map[string]cms.ItemDoc
	rels      []domain.Relation
	featured  domain.Featured
	weeks     domain.AshiqWeeks
	Subs      []cms.Submission
	nextID    int
	versions  map[string][]cms.Version // kind/id → oldest first
	trash     map[string]cms.TrashEntry
	seo       map[string]cms.SEO
	redirects map[string]cms.Redirect
	settings  map[string]cms.Setting
	work      map[string]cms.Work
	comments  []comment
	plans     map[domain.Ref]cms.Plan
	views     map[string][]cms.View
}

var (
	_ cms.Accounts = (*Repo)(nil)
	_ cms.Content  = (*Repo)(nil)
	_ cms.Inbox    = (*Repo)(nil)
	_ cms.History  = (*Repo)(nil)
)

// New returns an empty repository.
func New() *Repo {
	return &Repo{second: second{enrol: map[string]cms.Enrolment{}, codes: map[string]map[string]bool{}}, users: map[string]cms.User{}, sessions: map[string]cms.SessionRow{}, throttle: map[string]cms.Throttle{}, items: map[string]cms.ItemDoc{},
		versions: map[string][]cms.Version{}, trash: map[string]cms.TrashEntry{},
		seo: map[string]cms.SEO{}, redirects: map[string]cms.Redirect{},
		settings: map[string]cms.Setting{}, work: map[string]cms.Work{}, views: map[string][]cms.View{}}
}

func (r *Repo) id() string { r.nextID++; return fmt.Sprintf("00000000-0000-4000-8000-%012d", r.nextID) }

func (r *Repo) CreateUser(_ context.Context, email, hash string, sealed []byte, role cms.Role) (string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, u := range r.users {
		if strings.EqualFold(u.Email, email) {
			return "", cms.ErrConflict
		}
	}
	id := r.id()
	r.users[id] = cms.User{ID: id, Email: email, PasswordHash: hash, TOTPSealed: sealed, Role: role, Active: true, CreatedAt: time.Now()}
	return id, nil
}

// UpsertDemoUser implements cms.DemoAccounts.
func (r *Repo) UpsertDemoUser(_ context.Context, email, hash string, sealed []byte, role cms.Role) (created, skipped bool, err error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for id, u := range r.users {
		if strings.EqualFold(u.Email, email) {
			if !u.IsDemo {
				return false, true, nil
			}
			u.PasswordHash, u.TOTPSealed, u.Role, u.Active, u.FailedLogins, u.LockedUntil = hash, sealed, role, true, 0, nil
			r.users[id] = u
			return false, false, nil
		}
	}
	id := r.id()
	r.users[id] = cms.User{ID: id, Email: email, PasswordHash: hash, TOTPSealed: sealed, Role: role, Active: true, IsDemo: true, CreatedAt: time.Now()}
	return true, false, nil
}

func (r *Repo) UserByEmail(_ context.Context, email string) (cms.User, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, u := range r.users {
		if strings.EqualFold(u.Email, email) {
			return u, nil
		}
	}
	return cms.User{}, cms.ErrNotFound
}

func (r *Repo) UserByID(_ context.Context, id string) (cms.User, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	u, ok := r.users[id]
	if !ok {
		return cms.User{}, cms.ErrNotFound
	}
	return u, nil
}

func (r *Repo) ListUsers(context.Context) ([]cms.UserInfo, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var out []cms.UserInfo
	for _, u := range r.users {
		x := cms.UserInfo{ID: u.ID, Email: u.Email, Role: u.Role, Active: u.Active, IsDemo: u.IsDemo, TOTPPending: u.TOTPSealed == nil}
		for _, e := range r.AuditLog {
			if e.EntityID == u.ID && (e.Action == "letter_sent" || e.Action == "letter_unverified") {
				x.MailUnverified = e.Action == "letter_unverified"
			}
		}
		out = append(out, x)
	}
	return out, nil
}

func (r *Repo) CountUsers(context.Context) (int, error) { return len(r.users), nil }

func (r *Repo) UpdateUser(_ context.Context, id string, role cms.Role, active bool) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	u, ok := r.users[id]
	if !ok {
		return cms.ErrNotFound
	}
	u.Role, u.Active = role, active
	r.users[id] = u
	return nil
}

func (r *Repo) SetPassword(_ context.Context, email, hash string) error {
	return r.mutateByEmail(email, func(u *cms.User) { u.PasswordHash = hash })
}

func (r *Repo) SetTOTP(_ context.Context, email string, sealed []byte) error {
	return r.mutateByEmail(email, func(u *cms.User) {
		u.TOTPSealed, u.TOTPLastStep = sealed, 0
		u.FailedLogins, u.FirstFailure, u.LockedUntil = 0, nil, nil
		r.dropSecond(u.ID)
	})
}

func (r *Repo) mutateByEmail(email string, f func(*cms.User)) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for id, u := range r.users {
		if strings.EqualFold(u.Email, email) {
			f(&u)
			r.users[id] = u
			return nil
		}
	}
	return cms.ErrNotFound
}

func (r *Repo) RecordFailure(_ context.Context, id string, failures int, first time.Time, until *time.Time) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	u := r.users[id]
	u.FailedLogins, u.FirstFailure, u.LockedUntil = failures, &first, until
	r.users[id] = u
	return nil
}

func (r *Repo) RecordSuccess(_ context.Context, id string, step int64, at time.Time) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	u := r.users[id]
	if step != 0 && u.TOTPLastStep >= step {
		return cms.ErrNotFound
	}
	u.FailedLogins, u.FirstFailure, u.LockedUntil, u.TOTPLastStep, u.LastLoginAt = 0, nil, nil, max(step, u.TOTPLastStep), &at
	r.users[id] = u
	return nil
}

func (r *Repo) CreateSession(_ context.Context, s cms.SessionRow) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.sessions[string(s.TokenHash)] = s
	return nil
}

func (r *Repo) Session(_ context.Context, h []byte) (cms.SessionRow, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	s, ok := r.sessions[string(h)]
	if !ok {
		return cms.SessionRow{}, cms.ErrNotFound
	}
	u := r.users[s.UserID]
	s.Email, s.Role, s.Active = u.Email, u.Role, u.Active && u.TOTPSealed != nil
	return s, nil
}

func (r *Repo) TouchSession(_ context.Context, h []byte, at time.Time) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	s := r.sessions[string(h)]
	s.LastSeenAt = at
	r.sessions[string(h)] = s
	return nil
}

func (r *Repo) DeleteSession(_ context.Context, h []byte) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.sessions, string(h))
	return nil
}

func (r *Repo) DeleteUserSessions(_ context.Context, id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for k, s := range r.sessions {
		if s.UserID == id {
			delete(r.sessions, k)
		}
	}
	return nil
}

func (r *Repo) DeleteExpiredSessions(_ context.Context, now time.Time) (int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	n := 0
	for k, s := range r.sessions {
		if now.After(s.ExpiresAt) || now.Sub(s.LastSeenAt) > cms.IdleTimeout {
			delete(r.sessions, k)
			n++
		}
	}
	return n, nil
}

// Sessions returns the number of open sessions.
func (r *Repo) Sessions() int { r.mu.Lock(); defer r.mu.Unlock(); return len(r.sessions) }

func (r *Repo) Throttle(_ context.Context, key string) (cms.Throttle, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	t, ok := r.throttle[key]
	if !ok {
		return cms.Throttle{}, cms.ErrNotFound
	}
	return t, nil
}

func (r *Repo) SetThrottle(_ context.Context, key string, t cms.Throttle) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.throttle[key] = t
	return nil
}

func (r *Repo) ClearThrottle(_ context.Context, key string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.throttle, key)
	return nil
}

func (r *Repo) Audit(_ context.Context, e cms.AuditEntry) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	e.ID, e.At = int64(len(r.AuditLog)+1), time.Now()
	r.AuditLog = append(r.AuditLog, e)
	return nil
}

// CountAudit implements cms.Accounts.
func (r *Repo) CountAudit(context.Context, cms.AuditFilter) (int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return len(r.AuditLog), nil
}

func (r *Repo) ListAudit(context.Context, cms.AuditFilter, cms.Paging) ([]cms.AuditEntry, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]cms.AuditEntry(nil), r.AuditLog...), nil
}

// Actions returns the audit actions in order.
func (r *Repo) Actions() []string {
	r.mu.Lock()
	defer r.mu.Unlock()
	var out []string
	for _, e := range r.AuditLog {
		out = append(out, e.Action)
	}
	return out
}

// ---------- Content ----------

func key(k domain.Kind, id string) string { return string(k) + "/" + id }

// PutItem stores an item directly (test setup).
func (r *Repo) PutItem(doc cms.ItemDoc) {
	r.mu.Lock()
	defer r.mu.Unlock()
	doc.Rev = max(doc.Rev, 1)
	r.items[key(doc.Kind, doc.ID)] = doc
}

// Search implements cms.Content over slugs and titles.
func (r *Repo) Search(_ context.Context, folded string, _ []domain.Kind, limit int) ([]cms.ItemSummary, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := []cms.ItemSummary{}
	for _, d := range r.items {
		var f map[string]any
		_ = json.Unmarshal(d.Fields, &f)
		slug, _ := f["slug"].(string)
		title, _ := f["title"].(string)
		if strings.Contains(search.Fold(title+" "+slug), folded) && len(out) < limit {
			out = append(out, cms.ItemSummary{Kind: d.Kind, ID: d.ID, Slug: slug, Title: title, Workflow: d.Workflow})
		}
	}
	return out, nil
}

// List implements cms.Content (kind and workflow only; the rest of the
// filter is tested on PostgreSQL).
func (r *Repo) List(_ context.Context, p cms.ListParams) (cms.ItemPage, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	page := cms.ItemPage{Items: []cms.ItemSummary{}, Counts: map[domain.Kind]int{}}
	for _, d := range r.items {
		if p.Workflow != "" && d.Workflow != p.Workflow {
			continue
		}
		page.Counts[d.Kind]++
		if p.Kind == "" || d.Kind == p.Kind {
			var f map[string]any
			_ = json.Unmarshal(d.Fields, &f)
			slug, _ := f["slug"].(string)
			w := r.work[key(d.Kind, d.ID)]
			page.Items = append(page.Items, cms.ItemSummary{Kind: d.Kind, ID: d.ID, Slug: slug, Title: cms.TitleOfFields(f), Workflow: d.Workflow, Assignee: w.Assignee, Tags: w.Tags})
		}
	}
	sort.Slice(page.Items, func(i, j int) bool { return page.Items[i].ID < page.Items[j].ID })
	return page, nil
}

// PublishedSince implements cms.Content (the hour is tested on PostgreSQL).
func (r *Repo) PublishedSince(context.Context, time.Time) (int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	n := 0
	for _, d := range r.items {
		if d.Workflow == domain.WfPublished {
			n++
		}
	}
	return n, nil
}

// Check implements cms.Content.
func (r *Repo) Check(_ context.Context, doc cms.ItemDoc, create bool) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, ok := r.items[key(doc.Kind, doc.ID)]; ok && create {
		return cms.ErrConflict
	}
	return nil
}

// Work implements cms.Content.
func (r *Repo) Work(_ context.Context, kind domain.Kind, id string) (cms.Work, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.work[key(kind, id)], nil
}

// PutWork implements cms.Content.
func (r *Repo) PutWork(_ context.Context, kind domain.Kind, id string, w cms.Work) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.work[key(kind, id)] = w
	return nil
}

// Tags implements cms.Content.
func (r *Repo) Tags(context.Context) ([]string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := []string{}
	for _, w := range r.work {
		out = append(out, w.Tags...)
	}
	sort.Strings(out)
	return out, nil
}

func (r *Repo) Get(_ context.Context, k domain.Kind, id string) (cms.ItemDoc, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	d, ok := r.items[key(k, id)]
	if !ok {
		return cms.ItemDoc{}, cms.ErrNotFound
	}
	// Like the database: every relation touching the item, both directions.
	self := domain.Ref{Kind: k, ID: id}
	d.Relations = nil
	for _, x := range r.rels {
		if x.From == self || x.To == self {
			d.Relations = append(d.Relations, x)
		}
	}
	return d, nil
}

func (r *Repo) Save(_ context.Context, doc cms.ItemDoc, create bool) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, ok := r.items[key(doc.Kind, doc.ID)]; ok && create {
		return cms.ErrConflict
	}
	cur := r.items[key(doc.Kind, doc.ID)].Rev
	if !create && doc.Rev > 0 && doc.Rev != cur {
		return cms.ErrStale
	}
	doc.Rev = cur + 1
	r.items[key(doc.Kind, doc.ID)] = doc
	return nil
}

func (r *Repo) SetWorkflow(_ context.Context, k domain.Kind, id string, wf domain.Workflow, _ time.Time) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	d, ok := r.items[key(k, id)]
	if !ok {
		return cms.ErrNotFound
	}
	d.Workflow = wf
	d.Rev++
	r.items[key(k, id)] = d
	return nil
}

func (r *Repo) Delete(_ context.Context, k domain.Kind, id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.items, key(k, id))
	delete(r.seo, hkey(k, id))
	// Like ON DELETE CASCADE: relations touching the item go with it.
	self := domain.Ref{Kind: k, ID: id}
	keep := r.rels[:0]
	for _, x := range r.rels {
		if x.From != self && x.To != self {
			keep = append(keep, x)
		}
	}
	r.rels = keep
	return nil
}

func (r *Repo) SetRelations(_ context.Context, from domain.Ref, rels []domain.Relation) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	var keep []domain.Relation
	for _, x := range r.rels {
		if x.From != from {
			keep = append(keep, x)
		}
	}
	r.rels = append(keep, rels...)
	if d, ok := r.items[key(from.Kind, from.ID)]; ok {
		d.Rev++
		r.items[key(from.Kind, from.ID)] = d
	}
	return nil
}

// SetIncoming implements cms.Content.
func (r *Repo) SetIncoming(_ context.Context, to domain.Ref, rels []domain.Relation) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	bump := map[string]bool{key(to.Kind, to.ID): true}
	var keep []domain.Relation
	for _, x := range r.rels {
		if x.To != to || x.From == to {
			keep = append(keep, x)
			continue
		}
		bump[key(x.From.Kind, x.From.ID)] = true
	}
	for _, x := range rels {
		bump[key(x.From.Kind, x.From.ID)] = true
	}
	r.rels = append(keep, rels...)
	for k := range bump {
		if d, ok := r.items[k]; ok {
			d.Rev++
			r.items[k] = d
		}
	}
	return nil
}

// Titles implements cms.Content.
func (r *Repo) Titles(_ context.Context, refs []domain.Ref) (map[domain.Ref]string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := map[domain.Ref]string{}
	for _, ref := range refs {
		if d, ok := r.items[key(ref.Kind, ref.ID)]; ok {
			out[ref] = cms.TitleOf(d)
		}
	}
	return out, nil
}

func (r *Repo) Exists(_ context.Context, refs []domain.Ref) (map[domain.Ref]bool, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := map[domain.Ref]bool{}
	for _, ref := range refs {
		if _, ok := r.items[key(ref.Kind, ref.ID)]; ok {
			out[ref] = true
		}
	}
	return out, nil
}

func (r *Repo) Featured(context.Context) (domain.Featured, error) { return r.featured, nil }

func (r *Repo) FollowPublicationRights(context.Context, string) ([]cms.RightsChange, error) {
	return nil, nil
}

func (r *Repo) AshiqWeeks(context.Context) (domain.AshiqWeeks, error) { return r.weeks, nil }

func (r *Repo) PinAshiqWeek(_ context.Context, week, id string) error {
	r.weeks.Weeks = slices.DeleteFunc(r.weeks.Weeks, func(w domain.AshiqWeek) bool { return w.Week == week })
	if id != "" {
		r.weeks.Weeks = append(r.weeks.Weeks, domain.AshiqWeek{Week: week, AshiqID: id, Pinned: true})
	}
	return nil
}

func (r *Repo) SetAshiqWeekExcluded(_ context.Context, ids []string) error {
	r.weeks.Excluded = ids
	return nil
}

func (r *Repo) SetFeatured(_ context.Context, f domain.Featured) error { r.featured = f; return nil }

// ---------- Inbox ----------

func (r *Repo) AddSubmission(_ context.Context, s cms.Submission) (string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	s.ID, s.Status, s.CreatedAt = r.id(), "yeni", time.Now()
	r.Subs = append(r.Subs, s)
	return s.ID, nil
}

// CountSubmissions implements cms.Inbox.
func (r *Repo) CountSubmissions(ctx context.Context, form, status string) (int, error) {
	s, err := r.Submissions(ctx, form, status, cms.Paging{})
	return len(s), err
}

func (r *Repo) Submissions(_ context.Context, form, status string, _ cms.Paging) ([]cms.Submission, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var out []cms.Submission
	for _, s := range r.Subs {
		if (form == "" || s.Form == form) && (status == "" || s.Status == status) {
			out = append(out, s)
		}
	}
	return out, nil
}

func (r *Repo) SetSubmissionStatus(_ context.Context, id, status string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for i := range r.Subs {
		if r.Subs[i].ID == id {
			r.Subs[i].Status = status
			return nil
		}
	}
	return cms.ErrNotFound
}

func (r *Repo) DeleteSubmissionsBefore(_ context.Context, t time.Time) (int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var keep []cms.Submission
	n := 0
	for _, s := range r.Subs {
		if s.CreatedAt.Before(t) {
			n++
			continue
		}
		keep = append(keep, s)
	}
	r.Subs = keep
	return n, nil
}

var _ cms.InboxFiles = (*Repo)(nil)

func (r *Repo) sub(id string, f func(*cms.Submission)) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for i := range r.Subs {
		if r.Subs[i].ID == id {
			f(&r.Subs[i])
			return nil
		}
	}
	return cms.ErrNotFound
}

// Submission implements cms.InboxFiles.
func (r *Repo) Submission(_ context.Context, id string) (s cms.Submission, err error) {
	err = r.sub(id, func(x *cms.Submission) { s = *x })
	return s, err
}

// AddSubmissionFile implements cms.InboxFiles.
func (r *Repo) AddSubmissionFile(_ context.Context, id, mediaID, name string) error {
	return r.sub(id, func(x *cms.Submission) { x.Files = append(x.Files, cms.SubmissionFile{MediaID: mediaID, Name: name}) })
}

// SetSubmissionDraft implements cms.InboxFiles.
func (r *Repo) SetSubmissionDraft(_ context.Context, id, kind, draftID string) error {
	return r.sub(id, func(x *cms.Submission) { x.DraftKind, x.DraftID, x.Status = kind, draftID, "qebul" })
}
