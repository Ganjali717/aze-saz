package postgres

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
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
	_ cms.Accounts = (*CMS)(nil)
	_ cms.Content  = (*CMS)(nil)
	_ cms.Inbox    = (*CMS)(nil)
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
		out[i] = cms.UserInfo{ID: r.ID, Email: r.Email, Role: cms.Role(r.Role), Active: r.Active, LockedUntil: r.LockedUntil, CreatedAt: r.CreatedAt, LastLoginAt: r.LastLoginAt, IsDemo: r.IsDemo}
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
	n, err := c.q.SetUserTOTP(ctx, db.SetUserTOTPParams{Email: email, TotpSecret: sealed})
	if err == nil && n == 0 {
		return cms.ErrNotFound
	}
	return err
}

func (c *CMS) RecordFailure(ctx context.Context, id string, failures int, first time.Time, until *time.Time) error {
	return c.q.RecordLoginFailure(ctx, db.RecordLoginFailureParams{ID: id, FailedLogins: int32(min(failures, 1<<30)), FirstFailure: &first, LockedUntil: until}) // #nosec G115 -- clamped
}

func (c *CMS) RecordSuccess(ctx context.Context, id string, step int64, at time.Time) error {
	return c.q.RecordLoginSuccess(ctx, db.RecordLoginSuccessParams{ID: id, TotpLastStep: step, At: &at})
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

func (c *CMS) ListAudit(ctx context.Context, kind, id string, before int64, limit int) ([]cms.AuditEntry, error) {
	rows, err := c.q.ListAudit(ctx, db.ListAuditParams{EntityKind: kind, EntityID: id, BeforeID: before, Lim: int32(min(limit, 500))}) // #nosec G115 -- clamped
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

// ---------- Inbox ----------

func (c *CMS) AddSubmission(ctx context.Context, s cms.Submission) (string, error) {
	id, err := c.q.InsertSubmission(ctx, db.InsertSubmissionParams{Form: s.Form, Name: s.Name, Email: s.Email, Subject: s.Subject,
		MaterialType: s.MaterialType, Message: s.Message, Consent: s.Consent})
	return id, conflict(err)
}

func (c *CMS) Submissions(ctx context.Context, form, status string) ([]cms.Submission, error) {
	rows, err := c.q.ListSubmissions(ctx, db.ListSubmissionsParams{Form: form, Status: status})
	if err != nil {
		return nil, err
	}
	out := make([]cms.Submission, len(rows))
	for i, r := range rows {
		out[i] = cms.Submission{ID: r.ID, Form: r.Form, Name: r.Name, Email: r.Email, Subject: r.Subject, MaterialType: r.MaterialType,
			Message: r.Message, Status: r.Status, CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt}
	}
	return out, nil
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
	decode func(raw []byte, ed domain.Editorial) (store.Dataset, error)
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

func titleOf(v any) string {
	raw, _ := json.Marshal(v)
	var m map[string]any
	_ = json.Unmarshal(raw, &m)
	for _, k := range []string{"displayName", "title", "name", "term"} {
		if s, ok := m[k].(string); ok && s != "" {
			return s
		}
	}
	return ""
}

func (c *CMS) List(ctx context.Context, p cms.ListParams) ([]cms.ItemSummary, *store.Cursor, error) {
	params := db.CMSItemsParams{Kind: string(p.Kind), Workflow: string(p.Workflow), Patterns: likeWords(p.Text), Lim: int32(p.Limit + 1)} // #nosec G115 -- ≤ 101
	if p.After != nil {
		params.AfterKey, params.AfterID = p.After.Key, p.After.ID
	}
	rows, err := c.q.CMSItems(ctx, params)
	if err != nil {
		return nil, nil, err
	}
	var next *store.Cursor
	if len(rows) > p.Limit {
		rows = rows[:p.Limit]
		last := rows[len(rows)-1]
		key, err := c.q.CMSItemSortKey(ctx, db.CMSItemSortKeyParams{Kind: last.Kind, ID: last.ID})
		if err != nil {
			return nil, nil, err
		}
		next = &store.Cursor{Key: key, ID: last.ID}
	}
	out := make([]cms.ItemSummary, len(rows))
	for i, r := range rows {
		out[i] = c.summary(ctx, r)
	}
	return out, next, nil
}

// summary is a list row with its title, which lives in the kind's own table.
func (c *CMS) summary(ctx context.Context, r db.CMSItemsRow) cms.ItemSummary {
	it := cms.ItemSummary{Kind: domain.Kind(r.Kind), ID: r.ID, Slug: r.Slug, Workflow: domain.Workflow(r.Workflow),
		SourceStatus: domain.SourceStatus(r.SourceStatus), Rights: domain.Rights(r.Rights), IsSample: r.IsSample, UpdatedAt: r.UpdatedAt}
	if k, ok := kinds[domain.Kind(r.Kind)]; ok {
		if v, _, _, err := k.get(ctx, c.store, r.ID); err == nil {
			it.Title = titleOf(v)
		}
	}
	return it
}

// Search implements cms.Content.
func (c *CMS) Search(ctx context.Context, folded string, ks []domain.Kind, limit int) ([]cms.ItemSummary, error) {
	params := db.CMSSearchParams{Patterns: likeWords(folded), Q: folded, Lim: int32(limit)} // #nosec G115 -- a small constant
	for _, k := range ks {
		params.Kinds = append(params.Kinds, string(k))
	}
	rows, err := c.q.CMSSearch(ctx, params)
	if err != nil {
		return nil, err
	}
	out := make([]cms.ItemSummary, len(rows))
	for i, r := range rows {
		out[i] = c.summary(ctx, db.CMSItemsRow(r))
	}
	return out, nil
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
	ref := domain.Ref{Kind: kind, ID: id}
	from, err := c.store.Relations(ctx, store.RelationQuery{From: &ref})
	if err != nil {
		return cms.ItemDoc{}, err
	}
	to, err := c.store.Relations(ctx, store.RelationQuery{To: &ref})
	if err != nil {
		return cms.ItemDoc{}, err
	}
	return cms.ItemDoc{
		Kind: kind, ID: id, Workflow: ed.Workflow, UpdatedAt: ed.UpdatedAt, Fields: raw,
		Editorial: cms.EditorialDoc{SourceStatus: ed.SourceStatus, Rights: ed.Rights, EditorNote: ed.EditorNote, SourceIDs: nonNil(ed.SourceIDs), IsSample: ed.IsSample},
		Relations: append(nonNil(from), to...),
	}, nil
}

func (c *CMS) Save(ctx context.Context, doc cms.ItemDoc, create bool) error {
	k, ok := kinds[doc.Kind]
	if !ok {
		return cms.ErrNotFound
	}
	ed := domain.Editorial{Workflow: doc.Workflow, SourceStatus: doc.Editorial.SourceStatus, Rights: doc.Editorial.Rights,
		SourceIDs: nonNil(doc.Editorial.SourceIDs), EditorNote: doc.Editorial.EditorNote, IsSample: doc.Editorial.IsSample, UpdatedAt: doc.UpdatedAt}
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
	_, err = load(ctx, c.pool, d, false)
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
		old, err := q.Relations(ctx, db.RelationsParams{FromKind: string(from.Kind), FromID: from.ID, Types: []string{}})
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
				ToKind: string(r.To.Kind), ToID: r.To.ID, SourceID: r.SourceID, Status: string(r.Status), Note: r.Note,
			}); err != nil {
				return conflict(fmt.Errorf("relation %s: %w", r.ID, err))
			}
		}
		return nil
	})
}

func (c *CMS) Exists(ctx context.Context, refs []domain.Ref) (map[domain.Ref]bool, error) {
	return ExistingRefs(ctx, c.pool, refs)
}

func (c *CMS) Featured(ctx context.Context) (domain.Featured, error) { return c.store.Featured(ctx) }

func (c *CMS) SetFeatured(ctx context.Context, f domain.Featured) error {
	p := db.UpsertFeaturedParams{AshiqIds: nonNil(f.AshiqIDs), HavaIds: nonNil(f.HavaIDs)}
	if w := f.HavaOfWeek; w != nil {
		p.HavaOfWeekID, p.HavaOfWeekFrom, p.HavaOfWeekTo = &w.HavaID, w.From, w.To
	}
	return c.q.UpsertFeatured(ctx, p)
}
