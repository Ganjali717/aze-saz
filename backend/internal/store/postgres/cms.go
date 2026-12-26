package postgres

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres/db"
)

// CMS implements cms.Accounts, cms.Content and cms.Inbox over PostgreSQL.
type CMS struct {
	pool  *pgxpool.Pool
	q     *db.Queries
	store *Store
}

var (
	_ cms.Accounts   = (*CMS)(nil)
	_ cms.Content    = (*CMS)(nil)
	_ cms.Inbox      = (*CMS)(nil)
	_ cms.InboxFiles = (*CMS)(nil)
)

// Pool returns the underlying pool (tests).
func (c *CMS) Pool() *pgxpool.Pool { return c.pool }

// NewCMS returns the CMS repository over pool.
func NewCMS(pool *pgxpool.Pool) *CMS { return &CMS{pool: pool, q: db.New(pool), store: New(pool)} }

func notFound(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return cms.ErrNotFound
	}
	return err
}

// conflict maps unique and check violations to CMS errors.
func conflict(err error) error {
	var pg *pgconn.PgError
	if errors.As(err, &pg) {
		switch pg.Code {
		case "23505":
			if pg.ConstraintName == "publications_pdf" {
				return cms.ValidationError{Msg: "pdf: belongs to another publication"}
			}
			return cms.ErrConflict
		case "23514", "23502", "22P02", "23503":
			return cms.ValidationError{Msg: "a field value is not allowed (" + pg.ConstraintName + ")"}
		}
	}
	return err
}

// ---------- Accounts ----------

func userFrom(u db.User) cms.User {
	return cms.User{
		ID: u.ID, Email: u.Email, PasswordHash: u.PasswordHash, TOTPSealed: u.TotpSecret, TOTPLastStep: u.TotpLastStep,
		Role: cms.Role(u.Role), Active: u.Active, FailedLogins: int(u.FailedLogins), FirstFailure: u.FirstFailure,
		LockedUntil: u.LockedUntil, CreatedAt: u.CreatedAt, LastLoginAt: u.LastLoginAt, IsDemo: u.IsDemo,
	}
}

func (c *CMS) CreateUser(ctx context.Context, email, hash string, sealed []byte, role cms.Role) (string, error) {
	id, err := c.q.CreateUser(ctx, db.CreateUserParams{Email: email, PasswordHash: hash, TotpSecret: sealed, Role: string(role)})
	return id, conflict(err)
}

func (c *CMS) UserByEmail(ctx context.Context, email string) (cms.User, error) {
	u, err := c.q.UserByEmail(ctx, email)
	if err != nil {
		return cms.User{}, notFound(err)
	}
	return userFrom(u), nil
}

func (c *CMS) UserByID(ctx context.Context, id string) (cms.User, error) {
	u, err := c.q.UserByID(ctx, id)
	if err != nil {
		var pg *pgconn.PgError
		if errors.As(err, &pg) && pg.Code == "22P02" {
			return cms.User{}, cms.ErrNotFound
		}
		return cms.User{}, notFound(err)
	}
	return userFrom(u), nil
}

func (c *CMS) ListUsers(ctx context.Context) ([]cms.UserInfo, error) {
	rows, err := c.q.ListUsers(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]cms.UserInfo, len(rows))
	for i, r := range rows {
		out[i] = cms.UserInfo{ID: r.ID, Email: r.Email, Role: cms.Role(r.Role), Active: r.Active, LockedUntil: r.LockedUntil, CreatedAt: r.CreatedAt, LastLoginAt: r.LastLoginAt, IsDemo: r.IsDemo, TOTPPending: r.TotpPending, MailUnverified: r.MailUnverified}
	}
	return out, nil
}

// UpsertDemoUser implements cms.DemoAccounts.
func (c *CMS) UpsertDemoUser(ctx context.Context, email, hash string, sealed []byte, role cms.Role) (created, skipped bool, err error) {
	r, err := c.q.UpsertDemoUser(ctx, db.UpsertDemoUserParams{Email: email, PasswordHash: hash, TotpSecret: sealed, Role: string(role)})
	if errors.Is(err, pgx.ErrNoRows) {
		return false, true, nil // a real account owns this e-mail
	}
	if err != nil {
		return false, false, conflict(err)
	}
	return r.Created, false, nil
}

func (c *CMS) CountUsers(ctx context.Context) (int, error) {
	n, err := c.q.CountUsers(ctx)
	return int(n), err
}

func (c *CMS) UpdateUser(ctx context.Context, id string, role cms.Role, active bool) error {
	n, err := c.q.UpdateUserRole(ctx, db.UpdateUserRoleParams{ID: id, Role: string(role), Active: active})
	if err == nil && n == 0 {
		return cms.ErrNotFound
	}
	return err
}

func (c *CMS) SetPassword(ctx context.Context, email, hash string) error {
	n, err := c.q.SetUserPassword(ctx, db.SetUserPasswordParams{Email: email, PasswordHash: hash})
	if err == nil && n == 0 {
		return cms.ErrNotFound
	}
	return err
}

func (c *CMS) SetTOTP(ctx context.Context, email string, sealed []byte) error {
	return pgx.BeginFunc(ctx, c.pool, func(tx pgx.Tx) error {
		q := c.q.WithTx(tx)
		id, err := q.SetUserTOTP(ctx, db.SetUserTOTPParams{Email: email, TotpSecret: sealed})
		if err != nil {
			return notFound(err)
		}
		// What belonged to the old phone is worth nothing any more.
		return errors.Join(q.DropRecoveryCodes(ctx, id), q.DropEnrolments(ctx, id))
	})
}

func (c *CMS) RecordFailure(ctx context.Context, id string, failures int, first time.Time, until *time.Time) error {
	return c.q.RecordLoginFailure(ctx, db.RecordLoginFailureParams{ID: id, FailedLogins: int32(min(failures, 1<<30)), FirstFailure: &first, LockedUntil: until}) // #nosec G115 -- clamped
}

func (c *CMS) RecordSuccess(ctx context.Context, id string, step int64, at time.Time) error {
	return one(c.q.RecordLoginSuccess(ctx, db.RecordLoginSuccessParams{ID: id, TotpLastStep: step, At: &at}))
}

func (c *CMS) CreateSession(ctx context.Context, s cms.SessionRow) error {
	return c.q.CreateSession(ctx, db.CreateSessionParams{TokenHash: s.TokenHash, UserID: s.UserID, CsrfToken: s.CSRF,
		CreatedAt: s.CreatedAt, LastSeenAt: s.LastSeenAt, ExpiresAt: s.ExpiresAt})
}

func (c *CMS) Session(ctx context.Context, h []byte) (cms.SessionRow, error) {
	r, err := c.q.SessionByToken(ctx, h)
	if err != nil {
		return cms.SessionRow{}, notFound(err)
	}
	return cms.SessionRow{TokenHash: r.TokenHash, UserID: r.UserID, CSRF: r.CsrfToken, CreatedAt: r.CreatedAt,
		LastSeenAt: r.LastSeenAt, ExpiresAt: r.ExpiresAt, Email: r.Email, Role: cms.Role(r.Role), Active: r.Active}, nil
}

func (c *CMS) TouchSession(ctx context.Context, h []byte, at time.Time) error {
	return c.q.TouchSession(ctx, db.TouchSessionParams{TokenHash: h, LastSeenAt: at})
}

func (c *CMS) DeleteSession(ctx context.Context, h []byte) error { return c.q.DeleteSession(ctx, h) }

func (c *CMS) DeleteUserSessions(ctx context.Context, id string) error {
	return c.q.DeleteUserSessions(ctx, id)
}

func (c *CMS) DeleteExpiredSessions(ctx context.Context, now time.Time) (int, error) {
	if err := errors.Join(c.q.DeleteExpiredEnrolments(ctx, now), c.q.DeleteOldResets(ctx, now.Add(-24*time.Hour))); err != nil {
		return 0, err
	}
	n, err := c.q.DeleteExpiredSessions(ctx, db.DeleteExpiredSessionsParams{Now: now, IdleBefore: now.Add(-cms.IdleTimeout)})
	return int(n), err
}

func (c *CMS) Throttle(ctx context.Context, key string) (cms.Throttle, error) {
	r, err := c.q.ThrottleByIP(ctx, key)
	if err != nil {
		return cms.Throttle{}, notFound(err)
	}
	return cms.Throttle{Failures: int(r.Failures), FirstFailure: r.FirstFailure, LockedUntil: r.LockedUntil}, nil
}

func (c *CMS) SetThrottle(ctx context.Context, key string, t cms.Throttle) error {
	return c.q.UpsertThrottle(ctx, db.UpsertThrottleParams{IpKey: key, Failures: int32(min(t.Failures, 1<<30)), FirstFailure: t.FirstFailure, LockedUntil: t.LockedUntil}) // #nosec G115 -- clamped
}

func (c *CMS) ClearThrottle(ctx context.Context, key string) error {
	return c.q.ClearThrottle(ctx, key)
}

func strPtr(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func (c *CMS) Audit(ctx context.Context, e cms.AuditEntry) error {
	var diff []byte
	if e.Diff != nil {
		var err error
		if diff, err = json.Marshal(e.Diff); err != nil {
			return err
		}
	}
	return c.q.InsertAudit(ctx, db.InsertAuditParams{ActorID: strPtr(e.ActorID), ActorEmail: strPtr(e.ActorEmail), Action: e.Action,
		EntityKind: strPtr(e.EntityKind), EntityID: strPtr(e.EntityID), IpKey: strPtr(e.IPKey), Diff: diff})
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func (c *CMS) ListAudit(ctx context.Context, f cms.AuditFilter, pg cms.Paging) ([]cms.AuditEntry, error) {
	rows, err := c.q.ListAudit(ctx, db.ListAuditParams{EntityKind: f.Kind, EntityID: f.ID, Actor: f.Actor,
		GroupName: f.Group, Patterns: append([]string{}, cms.AuditGroups[f.Group]...), Since: f.Since, Lim: int32(pg.Size), Off: int32(pg.Offset())}) // #nosec G115 -- bounded by cms.PagingOf
	if err != nil {
		return nil, err
	}
	out := make([]cms.AuditEntry, len(rows))
	for i, r := range rows {
		e := cms.AuditEntry{ID: r.ID, At: r.At, ActorEmail: deref(r.ActorEmail), Action: r.Action, EntityKind: deref(r.EntityKind), EntityID: deref(r.EntityID)}
		if len(r.Diff) > 0 {
			_ = json.Unmarshal(r.Diff, &e.Diff)
		}
		out[i] = e
	}
	return out, nil
}

// CountAudit implements cms.Accounts.
func (c *CMS) CountAudit(ctx context.Context, f cms.AuditFilter) (int, error) {
	n, err := c.q.CountAudit(ctx, db.CountAuditParams{EntityKind: f.Kind, EntityID: f.ID, Actor: f.Actor,
		GroupName: f.Group, Patterns: append([]string{}, cms.AuditGroups[f.Group]...), Since: f.Since})
	return int(n), err
}

// ---------- Inbox ----------

func (c *CMS) AddSubmission(ctx context.Context, s cms.Submission) (string, error) {
	id, err := c.q.InsertSubmission(ctx, db.InsertSubmissionParams{Form: s.Form, Name: s.Name, Email: s.Email, Subject: s.Subject,
		MaterialType: s.MaterialType, Message: s.Message, Consent: s.Consent})
	return id, conflict(err)
}

// CountSubmissions implements cms.Inbox.
func (c *CMS) CountSubmissions(ctx context.Context, form, status string) (int, error) {
	n, err := c.q.CountSubmissions(ctx, db.CountSubmissionsParams{Form: form, Status: status})
	return int(n), err
}

func (c *CMS) Submissions(ctx context.Context, form, status string, pg cms.Paging) ([]cms.Submission, error) {
	rows, err := c.q.ListSubmissions(ctx, db.ListSubmissionsParams{Form: form, Status: status, Lim: int32(pg.Size), Off: int32(pg.Offset())}) // #nosec G115 -- bounded by cms.PagingOf
	if err != nil {
		return nil, err
	}
	out := make([]cms.Submission, len(rows))
	ids, at := make([]string, len(rows)), map[string]int{}
	for i, r := range rows {
		out[i] = submissionFrom(db.SubmissionByIDRow(r))
		ids[i], at[r.ID] = r.ID, i
	}
	files, err := c.q.SubmissionFiles(ctx, ids)
	if err != nil {
		return nil, err
	}
	for _, f := range files {
		s := &out[at[f.SubmissionID]]
		s.Files = append(s.Files, cms.SubmissionFile{MediaID: f.MediaID, Name: f.Name, Kind: f.MediaKind, Status: f.Status, Scan: f.Scan})
	}
	return out, nil
}

func submissionFrom(r db.SubmissionByIDRow) cms.Submission {
	return cms.Submission{ID: r.ID, Form: r.Form, Name: r.Name, Email: r.Email, Subject: r.Subject, MaterialType: r.MaterialType,
		Message: r.Message, Status: r.Status, CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt, Files: []cms.SubmissionFile{}, DraftKind: str(r.DraftKind), DraftID: str(r.DraftID)}
}

// Submission implements cms.InboxFiles.
func (c *CMS) Submission(ctx context.Context, id string) (cms.Submission, error) {
	r, err := c.q.SubmissionByID(ctx, id)
	if err != nil {
		return cms.Submission{}, noID(err)
	}
	s := submissionFrom(r)
	files, err := c.q.SubmissionFiles(ctx, []string{id})
	for _, f := range files {
		s.Files = append(s.Files, cms.SubmissionFile{MediaID: f.MediaID, Name: f.Name, Kind: f.MediaKind, Status: f.Status, Scan: f.Scan})
	}
	return s, err
}

// AddSubmissionFile implements cms.InboxFiles.
func (c *CMS) AddSubmissionFile(ctx context.Context, id, mediaID, name string) error {
	return conflict(c.q.AddSubmissionFile(ctx, db.AddSubmissionFileParams{SubmissionID: id, MediaID: mediaID, Name: name}))
}

// SetSubmissionDraft implements cms.InboxFiles.
func (c *CMS) SetSubmissionDraft(ctx context.Context, id, kind, draftID string) error {
	return one(c.q.SetSubmissionDraft(ctx, db.SetSubmissionDraftParams{ID: id, Kind: &kind, DraftID: &draftID}))
}

func (c *CMS) SetSubmissionStatus(ctx context.Context, id, status string) error {
	n, err := c.q.SetSubmissionStatus(ctx, db.SetSubmissionStatusParams{ID: id, Status: status})
	if err != nil {
		var pg *pgconn.PgError
		if errors.As(err, &pg) && pg.Code == "22P02" {
			return cms.ErrNotFound
		}
		return err
	}
	if n == 0 {
		return cms.ErrNotFound
	}
	return nil
}

func (c *CMS) DeleteSubmissionsBefore(ctx context.Context, t time.Time) (int, error) {
	n, err := c.q.DeleteOldSubmissions(ctx, t)
	return int(n), err
}

// ---------- Content ----------

// kindOps reads and writes one content kind through its domain type.
type kindOps struct {
	get    func(ctx context.Context, s *Store, id string) (any, domain.Editorial, string, error)
	many   func(ctx context.Context, s *Store, ids []string) ([]loaded, error)
	decode func(raw []byte, ed domain.Editorial) (store.Dataset, error)
}

// loaded is one item read for a list: its fields as the API sends them.
type loaded struct {
	fields map[string]any
	ed     domain.Editorial
}

func ops[T any](coll func(*Store) store.Collection[T], ed func(*T) *domain.Editorial, slug func(*T) string, put func(*store.Dataset, T)) kindOps {
	return kindOps{
		get: func(ctx context.Context, s *Store, id string) (any, domain.Editorial, string, error) {
			items, err := coll(s).ByIDs(ctx, []string{id}, store.AllStates)
			if err != nil {
				return nil, domain.Editorial{}, "", err
			}
			if len(items) == 0 {
				return nil, domain.Editorial{}, "", cms.ErrNotFound
			}
			x := items[0]
			return x, *ed(&x), slug(&x), nil
		},
		many: func(ctx context.Context, s *Store, ids []string) ([]loaded, error) {
			items, err := coll(s).ByIDs(ctx, ids, store.AllStates)
			if err != nil {
				return nil, err
			}
			out := make([]loaded, len(items))
			for i := range items {
				raw, err := json.Marshal(items[i])
				if err != nil {
					return nil, err
				}
				if err := json.Unmarshal(raw, &out[i].fields); err != nil {
					return nil, err
				}
				out[i].ed = *ed(&items[i])
			}
			return out, nil
		},
		decode: func(raw []byte, e domain.Editorial) (store.Dataset, error) {
			var x T
			dec := json.NewDecoder(bytes.NewReader(raw))
			if err := dec.Decode(&x); err != nil {
				return store.Dataset{}, cms.ValidationError{Msg: "fields do not match the item type"}
			}
			*ed(&x) = e
			var d store.Dataset
			put(&d, x)
			return d, nil
		},
	}
}

var kinds = map[domain.Kind]kindOps{
	domain.KindAshiq: ops(func(s *Store) store.Collection[domain.Ashiq] { return s.Ashiqs() },
		func(x *domain.Ashiq) *domain.Editorial { return &x.Editorial }, func(x *domain.Ashiq) string { return x.Slug },
		func(d *store.Dataset, x domain.Ashiq) { d.Ashiqs = append(d.Ashiqs, x) }),
	domain.KindHava: ops(func(s *Store) store.Collection[domain.Hava] { return s.Havas() },
		func(x *domain.Hava) *domain.Editorial { return &x.Editorial }, func(x *domain.Hava) string { return x.Slug },
		func(d *store.Dataset, x domain.Hava) { d.Havas = append(d.Havas, x) }),
	domain.KindPoem: ops(func(s *Store) store.Collection[domain.Poem] { return s.Poems() },
		func(x *domain.Poem) *domain.Editorial { return &x.Editorial }, func(x *domain.Poem) string { return x.Slug },
		func(d *store.Dataset, x domain.Poem) { d.Poems = append(d.Poems, x) }),
	domain.KindPublication: ops(func(s *Store) store.Collection[domain.Publication] { return s.Publications() },
		func(x *domain.Publication) *domain.Editorial { return &x.Editorial }, func(x *domain.Publication) string { return x.Slug },
		func(d *store.Dataset, x domain.Publication) { d.Publications = append(d.Publications, x) }),
	domain.KindMedia: ops(func(s *Store) store.Collection[domain.MediaAsset] { return s.Media() },
		func(x *domain.MediaAsset) *domain.Editorial { return &x.Editorial }, func(x *domain.MediaAsset) string { return x.Slug },
		func(d *store.Dataset, x domain.MediaAsset) { d.Media = append(d.Media, x) }),
	domain.KindNotation: ops(func(s *Store) store.Collection[domain.Notation] { return s.Notations() },
		func(x *domain.Notation) *domain.Editorial { return &x.Editorial }, func(x *domain.Notation) string { return x.Slug },
		func(d *store.Dataset, x domain.Notation) { d.Notations = append(d.Notations, x) }),
	domain.KindPlace: ops(func(s *Store) store.Collection[domain.Place] { return s.Places() },
		func(x *domain.Place) *domain.Editorial { return &x.Editorial }, func(x *domain.Place) string { return x.Slug },
		func(d *store.Dataset, x domain.Place) { d.Places = append(d.Places, x) }),
	domain.KindArchive: ops(func(s *Store) store.Collection[domain.ArchiveItem] { return s.Archive() },
		func(x *domain.ArchiveItem) *domain.Editorial { return &x.Editorial }, func(x *domain.ArchiveItem) string { return x.Slug },
		func(d *store.Dataset, x domain.ArchiveItem) { d.Archive = append(d.Archive, x) }),
	domain.KindLesson: ops(func(s *Store) store.Collection[domain.Lesson] { return s.Lessons() },
		func(x *domain.Lesson) *domain.Editorial { return &x.Editorial }, func(x *domain.Lesson) string { return x.Slug },
		func(d *store.Dataset, x domain.Lesson) { d.Lessons = append(d.Lessons, x) }),
	domain.KindNews: ops(func(s *Store) store.Collection[domain.News] { return s.News() },
		func(x *domain.News) *domain.Editorial { return &x.Editorial }, func(x *domain.News) string { return x.Slug },
		func(d *store.Dataset, x domain.News) { d.News = append(d.News, x) }),
	domain.KindPage: ops(func(s *Store) store.Collection[domain.Page] { return s.Pages() },
		func(x *domain.Page) *domain.Editorial { return &x.Editorial }, func(x *domain.Page) string { return x.Slug },
		func(d *store.Dataset, x domain.Page) { d.Pages = append(d.Pages, x) }),
	domain.KindSource: ops(func(s *Store) store.Collection[domain.Source] { return s.Sources() },
		func(x *domain.Source) *domain.Editorial { return &x.Editorial }, func(x *domain.Source) string { return x.ID },
		func(d *store.Dataset, x domain.Source) { d.Sources = append(d.Sources, x) }),
	domain.KindGlossary: ops(func(s *Store) store.Collection[domain.GlossaryTerm] { return s.Glossary() },
		func(x *domain.GlossaryTerm) *domain.Editorial { return &x.Editorial }, func(x *domain.GlossaryTerm) string { return x.Slug },
		func(d *store.Dataset, x domain.GlossaryTerm) { d.Glossary = append(d.Glossary, x) }),
	domain.KindInstrument: ops(func(s *Store) store.Collection[domain.Instrument] { return s.Instruments() },
		func(x *domain.Instrument) *domain.Editorial { return &x.Editorial }, func(x *domain.Instrument) string { return x.Slug },
		func(d *store.Dataset, x domain.Instrument) { d.Instruments = append(d.Instruments, x) }),
}

// likeWords turns a folded query into LIKE patterns, one per word; % and _
// are ordinary characters. No words: everything matches.
func likeWords(folded string) []string {
	out := []string{}
	for _, w := range strings.Fields(folded) {
		out = append(out, "%"+strings.NewReplacer(`\`, `\\`, "%", `\%`, "_", `\_`).Replace(w)+"%")
	}
	return out
}

// withEnvelope adds the formatted texts and the picture to an item's fields,
// where the CMS edits them.
func withEnvelope(kind domain.Kind, raw []byte, ed domain.Editorial) ([]byte, error) {
	var m map[string]json.RawMessage
	if err := json.Unmarshal(raw, &m); err != nil {
		return nil, err
	}
	var err error
	if len(ed.Rich) > 0 {
		if m["rich"], err = json.Marshal(ed.Rich); err != nil {
			return nil, err
		}
	}
	if cms.HasImage(kind) {
		if m["image"], err = json.Marshal(ed.Image); err != nil {
			return nil, err
		}
	}
	if _, ok := m["pdfMediaId"]; kind == domain.KindPublication && !ok {
		m["pdfMediaId"] = json.RawMessage("null")
	}
	return json.Marshal(m)
}

func (c *CMS) Get(ctx context.Context, kind domain.Kind, id string) (cms.ItemDoc, error) {
	k, ok := kinds[kind]
	if !ok {
		return cms.ItemDoc{}, cms.ErrNotFound
	}
	v, ed, _, err := k.get(ctx, c.store, id)
	if err != nil {
		return cms.ItemDoc{}, err
	}
	raw, err := json.Marshal(v)
	if err != nil {
		return cms.ItemDoc{}, err
	}
	if raw, err = withEnvelope(kind, raw, ed); err != nil {
		return cms.ItemDoc{}, err
	}
	ref := domain.Ref{Kind: kind, ID: id}
	from, err := c.store.Relations(ctx, store.RelationQuery{From: &ref})
	if err != nil {
		return cms.ItemDoc{}, err
	}
	to, err := c.store.Relations(ctx, store.RelationQuery{To: &ref})
	if err != nil {
		return cms.ItemDoc{}, err
	}
	hasFile := false
	if kind == domain.KindMedia {
		with, err := c.q.MediaWithFile(ctx, []string{id})
		if err != nil {
			return cms.ItemDoc{}, err
		}
		hasFile = len(with) > 0
	}
	return cms.ItemDoc{
		Kind: kind, ID: id, Rev: ed.Rev, Workflow: ed.Workflow, UpdatedAt: ed.UpdatedAt, Fields: raw,
		Editorial: cms.EditorialDoc{SourceStatus: ed.SourceStatus, Rights: ed.Rights, EditorNote: ed.EditorNote, SourceIDs: nonNil(ed.SourceIDs), IsSample: ed.IsSample, Unknown: ed.Unknown},
		HasFile:   hasFile,
		Relations: append(nonNil(from), to...),
	}, nil
}

func (c *CMS) Save(ctx context.Context, doc cms.ItemDoc, create bool) error {
	return c.save(ctx, doc, create, false)
}

// Check implements cms.Content.
func (c *CMS) Check(ctx context.Context, doc cms.ItemDoc, create bool) error {
	return c.save(ctx, doc, create, true)
}

func (c *CMS) save(ctx context.Context, doc cms.ItemDoc, create, dry bool) error {
	k, ok := kinds[doc.Kind]
	if !ok {
		return cms.ErrNotFound
	}
	ed := domain.Editorial{Workflow: doc.Workflow, SourceStatus: doc.Editorial.SourceStatus, Rights: doc.Editorial.Rights,
		SourceIDs: nonNil(doc.Editorial.SourceIDs), EditorNote: doc.Editorial.EditorNote, IsSample: doc.Editorial.IsSample, Unknown: doc.Editorial.Unknown, UpdatedAt: doc.UpdatedAt}
	var long struct {
		Rich  domain.RichDocs   `json:"rich"`
		Image *domain.ItemImage `json:"image"`
	}
	if err := json.Unmarshal(doc.Fields, &long); err != nil {
		return cms.ValidationError{Msg: "fields do not match the item type"}
	}
	ed.Rich, ed.Image = long.Rich, long.Image
	d, err := k.decode(doc.Fields, ed)
	if err != nil {
		return err
	}
	if create {
		exists, err := ExistingRefs(ctx, c.pool, []domain.Ref{{Kind: doc.Kind, ID: doc.ID}})
		if err != nil {
			return err
		}
		if len(exists) > 0 {
			return cms.ErrConflict
		}
	}
	// The row stays locked until the write is done: of two saves that
	// started from the same state only the first one passes.
	var fresh func(*db.Queries) error
	if !create && doc.Rev > 0 {
		fresh = func(q *db.Queries) error {
			rev, err := q.LockItemRev(ctx, db.LockItemRevParams{Kind: string(doc.Kind), ID: doc.ID})
			if err != nil {
				return notFound(err)
			}
			if rev != doc.Rev {
				return cms.ErrStale
			}
			return nil
		}
	}
	_, err = loadTx(ctx, c.pool, d, false, dry, fresh)
	if err != nil {
		return conflict(err)
	}
	return nil
}

func (c *CMS) SetWorkflow(ctx context.Context, kind domain.Kind, id string, wf domain.Workflow, at time.Time) error {
	n, err := c.q.SetWorkflow(ctx, db.SetWorkflowParams{Kind: string(kind), ID: id, Workflow: string(wf), UpdatedAt: at})
	if err == nil && n == 0 {
		return cms.ErrNotFound
	}
	return err
}

func (c *CMS) Delete(ctx context.Context, kind domain.Kind, id string) error {
	err := c.store.Delete(ctx, kind, id)
	if errors.Is(err, store.ErrNotFound) {
		return cms.ErrNotFound
	}
	return err
}

func (c *CMS) SetRelations(ctx context.Context, from domain.Ref, rels []domain.Relation) error {
	return pgx.BeginFunc(ctx, c.pool, func(tx pgx.Tx) error {
		q := db.New(tx)
		old, err := q.Relations(ctx, db.RelationsParams{FromKind: string(from.Kind), FromIds: []string{from.ID}, Types: []string{}})
		if err != nil {
			return err
		}
		keep := map[string]bool{}
		for _, r := range rels {
			keep[r.ID] = true
		}
		for _, r := range old {
			if !keep[r.ID] {
				if _, err := q.DeleteRelation(ctx, r.ID); err != nil {
					return err
				}
			}
		}
		for _, r := range rels {
			if err := q.UpsertRelation(ctx, db.UpsertRelationParams{
				ID: r.ID, Type: string(r.Type), FromKind: string(r.From.Kind), FromID: r.From.ID,
				ToKind: string(r.To.Kind), ToID: r.To.ID, SourceID: r.SourceID, Status: string(r.Status), Note: r.Note, Page: r.Page, Years: r.Years,
			}); err != nil {
				return conflict(fmt.Errorf("relation %s: %w", r.ID, err))
			}
		}
		return q.BumpItemRev(ctx, db.BumpItemRevParams{Kind: string(from.Kind), ID: from.ID})
	})
}

// SetIncoming implements cms.Content.
func (c *CMS) SetIncoming(ctx context.Context, to domain.Ref, rels []domain.Relation) error {
	return pgx.BeginFunc(ctx, c.pool, func(tx pgx.Tx) error {
		q := db.New(tx)
		old, err := q.Relations(ctx, db.RelationsParams{ToKind: string(to.Kind), ToIds: []string{to.ID}, Types: []string{}})
		if err != nil {
			return err
		}
		was := map[string]domain.Relation{}
		for _, r := range old {
			if from := (domain.Ref{Kind: domain.Kind(r.FromKind), ID: r.FromID}); from != to {
				was[r.ID] = relationOf(r)
			}
		}
		touched := map[domain.Ref]bool{}
		for _, r := range rels {
			o, ok := was[r.ID]
			delete(was, r.ID)
			if ok && reflect.DeepEqual(o, r) {
				continue
			}
			touched[r.From] = true
			if ok {
				touched[o.From] = true
			}
			if err := q.UpsertRelation(ctx, db.UpsertRelationParams{
				ID: r.ID, Type: string(r.Type), FromKind: string(r.From.Kind), FromID: r.From.ID,
				ToKind: string(to.Kind), ToID: to.ID, SourceID: r.SourceID, Status: string(r.Status), Note: r.Note, Page: r.Page, Years: r.Years,
			}); err != nil {
				return conflict(fmt.Errorf("relation %s: %w", r.ID, err))
			}
		}
		for id, r := range was {
			touched[r.From] = true
			if _, err := q.DeleteRelation(ctx, id); err != nil {
				return err
			}
		}
		if len(touched) > 0 {
			touched[to] = true
		}
		for ref := range touched {
			if err := q.BumpItemRev(ctx, db.BumpItemRevParams{Kind: string(ref.Kind), ID: ref.ID}); err != nil {
				return err
			}
		}
		return nil
	})
}

// Titles implements cms.Content.
func (c *CMS) Titles(ctx context.Context, refs []domain.Ref) (map[domain.Ref]string, error) {
	byKind := map[domain.Kind][]string{}
	for _, r := range refs {
		byKind[r.Kind] = append(byKind[r.Kind], r.ID)
	}
	out := map[domain.Ref]string{}
	for k, ids := range byKind {
		ops, ok := kinds[k]
		if !ok {
			continue
		}
		rows, err := ops.many(ctx, c.store, ids)
		if err != nil {
			return nil, err
		}
		for _, l := range rows {
			if id, _ := l.fields["id"].(string); id != "" {
				out[domain.Ref{Kind: k, ID: id}] = cms.TitleOfFields(l.fields)
			}
		}
	}
	return out, nil
}

func (c *CMS) Exists(ctx context.Context, refs []domain.Ref) (map[domain.Ref]bool, error) {
	return ExistingRefs(ctx, c.pool, refs)
}

func (c *CMS) Featured(ctx context.Context) (domain.Featured, error) { return c.store.Featured(ctx) }

// PinAshiqWeek gives a week to one ashiq; "" gives it back to the rotation.
func (c *CMS) PinAshiqWeek(ctx context.Context, week, ashiqID string) error {
	if ashiqID == "" {
		return c.q.UnpinAshiqWeek(ctx, week)
	}
	return c.q.PinAshiqWeek(ctx, db.PinAshiqWeekParams{Week: week, AshiqID: ashiqID})
}

// SetAshiqWeekExcluded replaces the ashiqs that are out of the rotation.
func (c *CMS) SetAshiqWeekExcluded(ctx context.Context, ids []string) error {
	return pgx.BeginFunc(ctx, c.pool, func(tx pgx.Tx) error {
		q := c.q.WithTx(tx)
		if err := q.ClearAshiqWeekExcluded(ctx); err != nil {
			return err
		}
		return q.AddAshiqWeekExcluded(ctx, nonNil(ids))
	})
}

// FollowPublicationRights implements cms.Content.
func (c *CMS) FollowPublicationRights(ctx context.Context, publicationID string) ([]cms.RightsChange, error) {
	rows, err := c.q.FollowPublicationRights(ctx, publicationID)
	if err != nil {
		return nil, err
	}
	out := make([]cms.RightsChange, len(rows))
	for i, r := range rows {
		out[i] = cms.RightsChange{MediaID: r.ID, Was: domain.Rights(r.Was), Now: domain.Rights(r.Became)}
	}
	return out, nil
}

func (c *CMS) AshiqWeeks(ctx context.Context) (domain.AshiqWeeks, error) {
	return c.store.AshiqWeeks(ctx)
}

func (c *CMS) SetFeatured(ctx context.Context, f domain.Featured) error {
	p := db.UpsertFeaturedParams{AshiqIds: nonNil(f.AshiqIDs), HavaIds: nonNil(f.HavaIDs)}
	if w := f.HavaOfWeek; w != nil {
		p.HavaOfWeekID, p.HavaOfWeekFrom, p.HavaOfWeekTo = &w.HavaID, w.From, w.To
	}
	return c.q.UpsertFeatured(ctx, p)
}
