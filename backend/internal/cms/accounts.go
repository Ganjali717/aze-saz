package cms

import (
	"context"
	"crypto/subtle"
	"errors"
	"log/slog"
	"sync"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
)

// Session lifetimes (EM, M3): 8 h idle, 7 days absolute.
const (
	IdleTimeout     = 8 * time.Hour
	AbsoluteTimeout = 7 * 24 * time.Hour
)

// Lockout (EM, M3): 5 failures within 15 minutes lock the account and the
// client address; each further lock doubles, up to an hour.
const (
	maxFailures   = 5
	failureWindow = 15 * time.Minute
	firstLock     = time.Minute
	maxLock       = time.Hour
)

// Errors of the account layer. ErrInvalidCredentials is deliberately the
// only answer to any wrong e-mail, password or code.
var (
	ErrInvalidCredentials = errors.New("cms: invalid credentials")
	ErrLocked             = errors.New("cms: sign-in temporarily locked")
	ErrNoSession          = errors.New("cms: no valid session")
	ErrForbidden          = errors.New("cms: forbidden")
	ErrNotFound           = errors.New("cms: not found")
	ErrConflict           = errors.New("cms: conflict")
	// ErrStale: the item was changed since the editor loaded it.
	ErrStale       = errors.New("cms: changed meanwhile")
	ErrUnavailable = errors.New("cms: not available without a database")
)

// ValidationError is a 422 with a message safe to show.
type ValidationError struct{ Msg string }

func (e ValidationError) Error() string { return e.Msg }

// User is an editor account as stored.
type User struct {
	ID           string
	Email        string
	PasswordHash string
	TOTPSealed   []byte // nil: to be set up at the next sign-in
	TOTPLastStep int64
	Role         Role
	Active       bool
	FailedLogins int
	FirstFailure *time.Time
	LockedUntil  *time.Time
	CreatedAt    time.Time
	LastLoginAt  *time.Time
	IsDemo       bool // local test user (api dev users); login only in development
}

// UserInfo is the public view of an editor (no secrets).
type UserInfo struct {
	ID          string     `json:"id"`
	Email       string     `json:"email"`
	Role        Role       `json:"role"`
	Active      bool       `json:"active"`
	LockedUntil *time.Time `json:"lockedUntil,omitempty"`
	CreatedAt   time.Time  `json:"createdAt"`
	LastLoginAt *time.Time `json:"lastLoginAt,omitempty"`
	IsDemo      bool       `json:"isDemo,omitempty"`
	Name        string     `json:"name"`
	Avatar      bool       `json:"avatar"`
	// TOTPPending: two-factor is set up at the next sign-in.
	TOTPPending bool `json:"totpPending,omitempty"`
	// MailUnverified: the last letter did not go out, since the address is not
	// confirmed at Cloudflare.
	MailUnverified bool `json:"mailUnverified,omitempty"`
}

// SessionRow is a stored session joined with its user.
type SessionRow struct {
	TokenHash  []byte
	UserID     string
	CSRF       string
	CreatedAt  time.Time
	LastSeenAt time.Time
	ExpiresAt  time.Time
	Email      string
	Role       Role
	Active     bool
}

// Throttle is the failure counter of one client address.
type Throttle struct {
	Failures     int
	FirstFailure time.Time
	LockedUntil  *time.Time
}

// AuditEntry is one line of the append-only journal.
type AuditEntry struct {
	ID         int64          `json:"id"`
	At         time.Time      `json:"at"`
	ActorID    string         `json:"-"`
	ActorEmail string         `json:"actor"`
	Action     string         `json:"action"`
	EntityKind string         `json:"entityKind,omitempty"`
	EntityID   string         `json:"entityId,omitempty"`
	IPKey      string         `json:"-"`
	Diff       map[string]any `json:"diff,omitempty"`
}

// AuditFilter narrows the journal; zero fields do not.
type AuditFilter struct {
	Kind, ID string
	Actor    string // e-mail
	Group    string // a key of AuditGroups
	Since    *time.Time
}

// AuditGroups are the groups of actions the journal can be narrowed to, as
// LIKE patterns.
var AuditGroups = map[string][]string{
	"text":    {"item%", "version%", "translation%", "relations%", "tags%", "assign%", "comment%", "submission%"},
	"publish": {"workflow:%", "plan%", "site_%", "featured_updated", "week_%"},
	"media":   {"media%", "restricted%", "folder%", "upload%", "youtube%"},
	"team":    {"login%", "logout", "user_%", "link_%", "invite_%", "password_%", "letter_%", "totp_%", "session_%", "profile_%"},
	"site":    {"site_%", "settings_%", "redirect%", "sitemap%", "featured_updated", "week_%"},
}

// Accounts is the storage of editors, sessions, throttle and audit.
type Accounts interface {
	CreateUser(ctx context.Context, email, hash string, totpSealed []byte, role Role) (string, error)
	UserByEmail(ctx context.Context, email string) (User, error) // ErrNotFound
	UserByID(ctx context.Context, id string) (User, error)
	ListUsers(ctx context.Context) ([]UserInfo, error)
	CountUsers(ctx context.Context) (int, error)
	UpdateUser(ctx context.Context, id string, role Role, active bool) error
	SetPassword(ctx context.Context, email, hash string) error
	// SetTOTP replaces the secret (nil: set up at the next sign-in) and
	// forgets the last step, the lock, the recovery codes and started set-ups.
	SetTOTP(ctx context.Context, email string, sealed []byte) error
	SecondFactor
	Resets
	RecordFailure(ctx context.Context, id string, failures int, first time.Time, lockedUntil *time.Time) error
	// RecordSuccess spends the step of a TOTP code: ErrNotFound when it, or a
	// later one, was spent meanwhile. Step 0 changes no step (recovery code).
	RecordSuccess(ctx context.Context, id string, totpStep int64, at time.Time) error

	CreateSession(ctx context.Context, s SessionRow) error
	Session(ctx context.Context, tokenHash []byte) (SessionRow, error) // ErrNotFound
	TouchSession(ctx context.Context, tokenHash []byte, at time.Time) error
	DeleteSession(ctx context.Context, tokenHash []byte) error
	DeleteUserSessions(ctx context.Context, userID string) error
	DeleteExpiredSessions(ctx context.Context, now time.Time) (int, error)

	Throttle(ctx context.Context, ipKey string) (Throttle, error) // ErrNotFound
	SetThrottle(ctx context.Context, ipKey string, t Throttle) error
	ClearThrottle(ctx context.Context, ipKey string) error

	Audit(ctx context.Context, e AuditEntry) error
	ListAudit(ctx context.Context, f AuditFilter, pg Paging) ([]AuditEntry, error)
	CountAudit(ctx context.Context, f AuditFilter) (int, error)
}

// Principal is the signed-in editor of a request.
type Principal struct {
	UserID    string `json:"id"`
	Email     string `json:"email"`
	Role      Role   `json:"role"`
	CSRF      string `json:"csrfToken"`
	tokenHash []byte
	IPKey     string `json:"-"`
}

// Service is the CMS: accounts plus content and inbox (content.go, inbox.go).
type Service struct {
	acc       Accounts
	content   Content
	inbox     Inbox
	views     Views    // nil: no saved views
	team      Teamwork // nil: no comments, presence and plans
	here      presence
	online    online
	trans     TranslationStore // nil: no translations
	library   Library          // nil: no media library
	docs      SiteDocStore     // nil: no site builder
	lineage   LineageStore     // nil: no builder of the lineage
	people    TeamStore        // nil: no profiles and links
	hist      History          // nil: no versions, delete is final (M3)
	seo       SEOStore         // nil: no SEO overrides and redirects
	redirects *redirectCache
	seoCache  *seoCache
	settings  SettingsStore // nil: no site settings, dashboard or /site
	public    *publicCache
	keys      auth.Keys
	logger    *slog.Logger
	now       func() time.Time
	// demoLogin lets is_demo users sign in: APP_ENV=development only.
	demoLogin bool
	youtube   YouTubeLookup // nil: no oEmbed metadata
	// posterQueue queues the cover of a YouTube video; nil: not mirrored.
	posterQueue func(ctx context.Context, mediaID, videoID string) error
	rightsQueue func(ctx context.Context, mediaID string) error // nil: no media
	mailer      Mailer                                          // nil: no letters
	mailSite    string
	mails       sync.WaitGroup
	ytState
}

// SetDemoLogin allows the local test users (is_demo) to sign in. serve
// turns it on only with APP_ENV=development; off, their login fails like a
// wrong password.
func (s *Service) SetDemoLogin(on bool) { s.demoLogin = on }

// DemoAccounts stores the local test users (development only).
type DemoAccounts interface {
	// UpsertDemoUser creates the user or refreshes its password and TOTP
	// secret. A non-demo account with that e-mail is left alone
	// (skipped=true).
	UpsertDemoUser(ctx context.Context, email, hash string, totpSealed []byte, role Role) (created, skipped bool, err error)
}

// EnsureDemoUser creates or refreshes one local test user. Callers check
// the environment first (api dev users refuses outside development).
func (s *Service) EnsureDemoUser(ctx context.Context, email, password string, totpSecret []byte, role Role) (created, skipped bool, err error) {
	d, ok := s.acc.(DemoAccounts)
	if !ok {
		return false, false, errors.New("cms: storage has no demo users")
	}
	if !ValidRole(role) || !validEmail(email) {
		return false, false, ValidationError{"invalid demo user"}
	}
	hash, err := auth.HashPassword(password)
	if err != nil {
		return false, false, ValidationError{err.Error()}
	}
	sealed, err := s.keys.Seal(totpSecret)
	if err != nil {
		return false, false, err
	}
	created, skipped, err = d.UpsertDemoUser(ctx, email, hash, sealed, role)
	if err == nil && created {
		s.audit(ctx, AuditEntry{ActorEmail: "cli", Action: "user_created", EntityKind: "user", EntityID: email, Diff: map[string]any{"email": email, "role": role, "demo": true}})
	}
	return created, skipped, err
}

// DemoTOTPCode is the current code of a local test user and the seconds it
// stays valid (api dev totp). Only is_demo users: real accounts never.
func (s *Service) DemoTOTPCode(ctx context.Context, email string) (string, int, error) {
	u, err := s.acc.UserByEmail(ctx, email)
	if err != nil {
		return "", 0, err
	}
	if !u.IsDemo {
		return "", 0, ErrForbidden
	}
	secret, err := s.keys.Open(u.TOTPSealed)
	if err != nil {
		return "", 0, err
	}
	now := s.now()
	return auth.TOTPCode(secret, now), int(30 - now.Unix()%30), nil
}

// NewService wires the CMS. content and inbox may be nil until set.
func NewService(acc Accounts, content Content, inbox Inbox, keys auth.Keys, logger *slog.Logger) *Service {
	return &Service{acc: acc, content: content, inbox: inbox, keys: keys, logger: logger, now: time.Now}
}

// SetClock replaces the clock (tests).
func (s *Service) SetClock(now func() time.Time) { s.now = now }

// Keys returns the AUTH_KEY material (IP pseudonymisation for handlers).
func (s *Service) Keys() auth.Keys { return s.keys }

// LoginResult carries the new session token (cookie) and the principal.
type LoginResult struct {
	Token     string
	Principal Principal
	Expires   time.Time
}

func lockFor(locks int) time.Duration {
	d := firstLock
	for i := 1; i < locks && d < maxLock; i++ {
		d *= 2
	}
	return min(d, maxLock)
}

// Login checks e-mail, password and TOTP code and opens a session. Every
// failure looks the same to the caller; failures count per account and per
// client address and lock both after five within fifteen minutes.
func (s *Service) Login(ctx context.Context, email, password, code, ip string) (LoginResult, error) {
	now := s.now()
	ipKey := s.keys.IPKey(ip)
	if th, err := s.acc.Throttle(ctx, ipKey); err == nil && th.LockedUntil != nil && now.Before(*th.LockedUntil) {
		s.audit(ctx, AuditEntry{Action: "login_locked_ip", IPKey: ipKey})
		return LoginResult{}, ErrLocked
	}
	u, err := s.acc.UserByEmail(ctx, email)
	if err != nil && !errors.Is(err, ErrNotFound) {
		return LoginResult{}, err
	}
	known := err == nil
	if known && u.LockedUntil != nil && now.Before(*u.LockedUntil) {
		s.audit(ctx, AuditEntry{ActorID: u.ID, ActorEmail: u.Email, Action: "login_locked", IPKey: ipKey})
		return LoginResult{}, ErrLocked
	}
	hash := ""
	if known {
		hash = u.PasswordHash
	}
	ok := auth.VerifyPassword(hash, password) // runs even for unknown users (timing)
	var step int64
	if known && u.IsDemo && !s.demoLogin {
		ok = false // test users exist for development only
	}
	recovery := false
	if ok && known && u.Active && u.TOTPSealed != nil {
		if ok, step, recovery, err = s.secondFactor(ctx, u, code, now); err != nil {
			return LoginResult{}, err
		}
	} else {
		ok = false
	}
	if !ok {
		if err := s.fail(ctx, u, known, ipKey, now); err != nil {
			return LoginResult{}, err
		}
		return LoginResult{}, ErrInvalidCredentials
	}
	if err := s.acc.RecordSuccess(ctx, u.ID, step, now); err != nil {
		if errors.Is(err, ErrNotFound) { // the same code in another request just now
			err = ErrInvalidCredentials
		}
		return LoginResult{}, err
	}
	if err := s.acc.ClearThrottle(ctx, ipKey); err != nil {
		return LoginResult{}, err
	}
	if recovery {
		left, err := s.acc.RecoveryCodesLeft(ctx, u.ID)
		if err != nil {
			return LoginResult{}, err
		}
		s.audit(ctx, AuditEntry{ActorID: u.ID, ActorEmail: u.Email, Action: "login_recovery", IPKey: ipKey, EntityKind: "user", EntityID: u.ID, Diff: map[string]any{"left": left}})
	}
	return s.openSession(ctx, u, ipKey, now)
}

// openSession signs a user in whose password and second factor were right.
func (s *Service) openSession(ctx context.Context, u User, ipKey string, now time.Time) (LoginResult, error) {
	token, err := auth.NewToken()
	if err != nil {
		return LoginResult{}, err
	}
	csrf, err := auth.NewToken()
	if err != nil {
		return LoginResult{}, err
	}
	row := SessionRow{
		TokenHash: auth.TokenHash(token), UserID: u.ID, CSRF: csrf,
		CreatedAt: now, LastSeenAt: now, ExpiresAt: now.Add(AbsoluteTimeout),
	}
	if err := s.acc.CreateSession(ctx, row); err != nil {
		return LoginResult{}, err
	}
	// Who signs in remembers the password: an open link is not needed.
	if err := s.acc.CloseResets(ctx, u.ID, now); err != nil {
		return LoginResult{}, err
	}
	s.audit(ctx, AuditEntry{ActorID: u.ID, ActorEmail: u.Email, Action: "login", IPKey: ipKey})
	return LoginResult{
		Token:     token,
		Principal: Principal{UserID: u.ID, Email: u.Email, Role: u.Role, CSRF: csrf, tokenHash: row.TokenHash, IPKey: ipKey},
		Expires:   row.ExpiresAt,
	}, nil
}

func (s *Service) fail(ctx context.Context, u User, known bool, ipKey string, now time.Time) error {
	th, err := s.acc.Throttle(ctx, ipKey)
	if err != nil && !errors.Is(err, ErrNotFound) {
		return err
	}
	if err != nil || now.Sub(th.FirstFailure) > failureWindow {
		th = Throttle{FirstFailure: now}
	}
	th.Failures++
	if th.Failures >= maxFailures {
		until := now.Add(lockFor(th.Failures - maxFailures + 1))
		th.LockedUntil = &until
	}
	if err := s.acc.SetThrottle(ctx, ipKey, th); err != nil {
		return err
	}
	entry := AuditEntry{Action: "login_failed", IPKey: ipKey}
	if known {
		return s.failAccount(ctx, u, ipKey, now)
	}
	s.audit(ctx, entry)
	return nil
}

// failAccount counts a failure of one account and locks it after five.
func (s *Service) failAccount(ctx context.Context, u User, ipKey string, now time.Time) error {
	entry := AuditEntry{ActorID: u.ID, ActorEmail: u.Email, Action: "login_failed", IPKey: ipKey}
	first := now
	failures := u.FailedLogins + 1
	if u.FirstFailure != nil && now.Sub(*u.FirstFailure) <= failureWindow {
		first = *u.FirstFailure
	} else {
		failures = 1
	}
	var until *time.Time
	if failures >= maxFailures {
		t := now.Add(lockFor(failures - maxFailures + 1))
		until = &t
		entry.Action = "login_failed_locked"
	}
	if err := s.acc.RecordFailure(ctx, u.ID, failures, first, until); err != nil {
		return err
	}
	s.audit(ctx, entry)
	return nil
}

// Authenticate resolves a session cookie token. It enforces both timeouts,
// deletes dead sessions and refreshes last_seen_at.
func (s *Service) Authenticate(ctx context.Context, token, ip string) (Principal, error) {
	if token == "" {
		return Principal{}, ErrNoSession
	}
	h := auth.TokenHash(token)
	row, err := s.acc.Session(ctx, h)
	if errors.Is(err, ErrNotFound) {
		return Principal{}, ErrNoSession
	}
	if err != nil {
		return Principal{}, err
	}
	now := s.now()
	if !row.Active || now.After(row.ExpiresAt) || now.Sub(row.LastSeenAt) > IdleTimeout {
		_ = s.acc.DeleteSession(ctx, h)
		return Principal{}, ErrNoSession
	}
	if now.Sub(row.LastSeenAt) > time.Minute {
		if err := s.acc.TouchSession(ctx, h, now); err != nil {
			return Principal{}, err
		}
	}
	s.online.touch(row.UserID, now)
	return Principal{UserID: row.UserID, Email: row.Email, Role: row.Role, CSRF: row.CSRF, tokenHash: h, IPKey: s.keys.IPKey(ip)}, nil
}

// CheckCSRF compares the request's token with the session's in constant time.
func (p Principal) CheckCSRF(token string) bool {
	return token != "" && subtle.ConstantTimeCompare([]byte(token), []byte(p.CSRF)) == 1
}

// Logout deletes the session on the server.
func (s *Service) Logout(ctx context.Context, p Principal) error {
	s.audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, Action: "logout", IPKey: p.IPKey})
	return s.acc.DeleteSession(ctx, p.tokenHash)
}

// Require returns ErrForbidden unless p may perform act.
func Require(p Principal, act Action) error {
	if !Can(p.Role, act) {
		return ErrForbidden
	}
	return nil
}

// audit writes an entry; a failure is logged, never returned, so an audit
// outage cannot be used to learn anything. Content changes use auditStrict.
func (s *Service) audit(ctx context.Context, e AuditEntry) {
	if err := s.acc.Audit(ctx, e); err != nil {
		s.logger.ErrorContext(ctx, "audit write failed", "action", e.Action, "err", err)
	}
}

// NewUserSecret creates the TOTP secret for a new or reset account and
// returns it sealed (for storage) and plain (to show once).
func (s *Service) NewUserSecret() (sealed, plain []byte, err error) {
	plain, err = auth.NewTOTPSecret()
	if err != nil {
		return nil, nil, err
	}
	sealed, err = s.keys.Seal(plain)
	return sealed, plain, err
}

// CreateUser adds an editor (CLI and super_admin). The authenticator is set
// up by the editor at the first sign-in: nobody else ever sees the secret.
func (s *Service) CreateUser(ctx context.Context, actor *Principal, email, password string, role Role) error {
	if actor != nil {
		if err := Require(*actor, ActUsers); err != nil {
			return err
		}
	}
	if !ValidRole(role) {
		return ValidationError{"unknown role"}
	}
	if !validEmail(email) {
		return ValidationError{"invalid e-mail"}
	}
	hash, err := auth.HashPassword(password)
	if err != nil {
		return ValidationError{err.Error()}
	}
	id, err := s.acc.CreateUser(ctx, email, hash, nil, role)
	if err != nil {
		return err
	}
	e := AuditEntry{Action: "user_created", EntityKind: "user", EntityID: id, Diff: map[string]any{"email": email, "role": role}}
	if actor != nil {
		e.ActorID, e.ActorEmail, e.IPKey = actor.UserID, actor.Email, actor.IPKey
	} else {
		e.ActorEmail = "cli"
	}
	s.audit(ctx, e)
	return nil
}

// UpdateUser changes another editor's role or active flag (super_admin). An
// editor cannot change their own role; every session of the user ends.
func (s *Service) UpdateUser(ctx context.Context, p Principal, id string, role Role, active bool) error {
	if err := Require(p, ActUsers); err != nil {
		return err
	}
	if id == p.UserID {
		return ErrForbidden
	}
	if !ValidRole(role) {
		return ValidationError{"unknown role"}
	}
	old, err := s.acc.UserByID(ctx, id)
	if err != nil {
		return err
	}
	if err := s.acc.UpdateUser(ctx, id, role, active); err != nil {
		return err
	}
	if err := s.acc.DeleteUserSessions(ctx, id); err != nil {
		return err
	}
	s.audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "user_updated", EntityKind: "user", EntityID: id,
		Diff: map[string]any{"role": []any{old.Role, role}, "active": []any{old.Active, active}}})
	return nil
}

// Users lists editors (super_admin).
func (s *Service) Users(ctx context.Context, p Principal, pg Paging) (PageOf[UserInfo], error) {
	if err := Require(p, ActUsers); err != nil {
		return PageOf[UserInfo]{}, err
	}
	list, err := s.acc.ListUsers(ctx) // a team, not a crowd: read whole for the names
	if err != nil {
		return PageOf[UserInfo]{}, err
	}
	if list, err = s.named(ctx, list); err != nil {
		return PageOf[UserInfo]{}, err
	}
	return cut(list, pg), nil
}

// AuditLog lists journal entries, newest first.
func (s *Service) AuditLog(ctx context.Context, p Principal, f AuditFilter, pg Paging) (PageOf[AuditEntry], error) {
	if err := Require(p, ActAudit); err != nil {
		return PageOf[AuditEntry]{}, err
	}
	if _, ok := AuditGroups[f.Group]; f.Group != "" && !ok {
		return PageOf[AuditEntry]{}, ValidationError{"invalid query"}
	}
	items, err := s.acc.ListAudit(ctx, f, pg)
	if err != nil {
		return PageOf[AuditEntry]{}, err
	}
	total, err := s.acc.CountAudit(ctx, f)
	return pageOf(items, total, pg), err
}

// Record writes an audit entry for an action done outside this package
// (media uploads, restricted URLs).
func (s *Service) Record(ctx context.Context, p Principal, action, kind, id string, diff map[string]any) {
	s.audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: action, EntityKind: kind, EntityID: id, Diff: diff})
}

// Sweep deletes expired sessions (periodic job).
func (s *Service) Sweep(ctx context.Context) (int, error) {
	return s.acc.DeleteExpiredSessions(ctx, s.now())
}

func validEmail(e string) bool {
	if len(e) < 3 || len(e) > 254 {
		return false
	}
	at := -1
	for i, c := range e {
		if c == '@' {
			if at >= 0 {
				return false
			}
			at = i
		}
		if c <= ' ' {
			return false
		}
	}
	return at > 0 && at < len(e)-1
}
