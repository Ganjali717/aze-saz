package cms

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/jpeg"
	"strings"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
)

// The team (C7, mockups A12 and A18): editors come by a link, never by a
// password somebody else chose; everybody has two-factor sign-in before the
// account exists.

// LinkKind is what a team link is for.
type LinkKind string

// The links a super_admin can make.
const (
	LinkInvite   LinkKind = "invite"   // a new editor
	LinkTOTP     LinkKind = "totp"     // a new phone: asks for the password
	LinkPassword LinkKind = "password" // a forgotten password: asks for the code
)

// LinkTTL is how long a link works.
const LinkTTL = 3 * 24 * time.Hour

const maxLinkFailures = 5

// Profile is the name and picture of an editor.
type Profile struct {
	Name      string
	HasAvatar bool
	UpdatedAt time.Time
}

// TeamLink is a link as stored: only the hash of its token.
type TeamLink struct {
	ID         string
	TokenHash  []byte
	Kind       LinkKind
	Email      string
	Name       string
	Role       Role
	UserID     string // "" for an invite
	TOTPSealed []byte
	Failures   int
	CreatedAt  time.Time
	ExpiresAt  time.Time
	UsedAt     *time.Time
}

// Invite is an open invitation in the list of the team.
type Invite struct {
	ID        string    `json:"id"`
	Email     string    `json:"email"`
	Name      string    `json:"name"`
	Role      Role      `json:"role"`
	CreatedAt time.Time `json:"createdAt"`
	ExpiresAt time.Time `json:"expiresAt"`
}

// SessionInfo is a signed-in device of an editor.
type SessionInfo struct {
	ID         string    `json:"id"`
	Agent      string    `json:"agent"`
	CreatedAt  time.Time `json:"createdAt"`
	LastSeenAt time.Time `json:"lastSeenAt"`
	Current    bool      `json:"current"`
	TokenHash  []byte    `json:"-"`
}

// TeamStore keeps profiles, links and the list of sessions.
type TeamStore interface {
	Profiles(ctx context.Context) (map[string]Profile, error)
	SetProfileName(ctx context.Context, userID, name string, at time.Time) error
	SetAvatar(ctx context.Context, userID string, jpeg []byte, at time.Time) error
	Avatar(ctx context.Context, userID string) ([]byte, error) // ErrNotFound

	Sessions(ctx context.Context, userID string) ([]SessionInfo, error)
	NameSession(ctx context.Context, tokenHash []byte, agent string) error
	EndSession(ctx context.Context, userID, id string) error // ErrNotFound
	EndOtherSessions(ctx context.Context, userID string, keep []byte) error

	AddLink(ctx context.Context, l TeamLink) error // older open links of the kind go
	Link(ctx context.Context, tokenHash []byte) (TeamLink, error)
	OpenInvites(ctx context.Context) ([]Invite, error)
	DropInvite(ctx context.Context, id string) error
	SetLinkSecret(ctx context.Context, id string, sealed []byte) error
	LinkFailed(ctx context.Context, id string) error
	UseLink(ctx context.Context, id string, at time.Time) error // ErrNotFound when used
}

// SetTeamStore turns on profiles and links.
func (s *Service) SetTeamStore(t TeamStore) { s.people = t }

var errLink = ValidationError{"this link does not work any more"}

func cleanName(name string) (string, error) {
	name = strings.Join(strings.Fields(name), " ")
	if name != "" && !plain(name, 80) {
		return "", ValidationError{"name: up to 80 characters, no < >"}
	}
	return name, nil
}

// NewLink makes a link and returns its token, shown once. For an invite
// email, name and role describe the new editor; otherwise userID says whose
// phone or password it is.
func (s *Service) NewLink(ctx context.Context, p Principal, kind LinkKind, email, name string, role Role, userID string) (string, error) {
	if err := Require(p, ActUsers); err != nil {
		return "", err
	}
	if s.people == nil {
		return "", ErrUnavailable
	}
	name, err := cleanName(name)
	if err != nil {
		return "", err
	}
	l := TeamLink{Kind: kind, Email: strings.TrimSpace(email), Name: name, Role: role}
	switch kind {
	case LinkInvite:
		if !validEmail(l.Email) {
			return "", ValidationError{"invalid e-mail"}
		}
		if !ValidRole(role) {
			return "", ValidationError{"unknown role"}
		}
		if _, err := s.acc.UserByEmail(ctx, l.Email); err == nil {
			return "", ValidationError{"this e-mail has an account already"}
		} else if !errors.Is(err, ErrNotFound) {
			return "", err
		}
	case LinkTOTP, LinkPassword:
		u, err := s.acc.UserByID(ctx, userID)
		if err != nil {
			return "", err
		}
		l.Email, l.Role, l.UserID = u.Email, u.Role, u.ID
	default:
		return "", ValidationError{"invalid query"}
	}
	token, err := auth.NewToken()
	if err != nil {
		return "", err
	}
	l.TokenHash, l.CreatedAt = auth.TokenHash(token), s.now()
	l.ExpiresAt = l.CreatedAt.Add(LinkTTL)
	if err := s.people.AddLink(ctx, l); err != nil {
		return "", err
	}
	// Whoever holds the lost phone or the old password is out at once.
	if l.UserID != "" {
		if err := s.acc.DeleteUserSessions(ctx, l.UserID); err != nil {
			return "", err
		}
	}
	return token, s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "link_" + string(kind),
		EntityKind: "user", EntityID: l.UserID, Diff: map[string]any{"email": l.Email, "role": l.Role}})
}

// Invites lists the invitations nobody has used yet.
func (s *Service) Invites(ctx context.Context, p Principal) ([]Invite, error) {
	if err := Require(p, ActUsers); err != nil {
		return nil, err
	}
	if s.people == nil {
		return []Invite{}, nil
	}
	return s.people.OpenInvites(ctx)
}

// DropInvite takes an invitation back.
func (s *Service) DropInvite(ctx context.Context, p Principal, id string) error {
	if err := Require(p, ActUsers); err != nil {
		return err
	}
	if s.people == nil {
		return ErrUnavailable
	}
	if err := s.people.DropInvite(ctx, id); err != nil {
		return err
	}
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "invite_dropped", EntityKind: "user", EntityID: id})
}

func (s *Service) link(ctx context.Context, token string) (TeamLink, error) {
	if s.people == nil {
		return TeamLink{}, ErrUnavailable
	}
	if len(token) > 200 || token == "" {
		return TeamLink{}, errLink
	}
	l, err := s.people.Link(ctx, auth.TokenHash(token))
	if errors.Is(err, ErrNotFound) {
		return TeamLink{}, errLink
	}
	if err != nil {
		return TeamLink{}, err
	}
	if l.UsedAt != nil || l.Failures >= maxLinkFailures || !s.now().Before(l.ExpiresAt) {
		return TeamLink{}, errLink
	}
	return l, nil
}

// LinkView is what the holder of a link sees. Secret and URI are there when
// an authenticator app is to be set up.
type LinkView struct {
	Kind   LinkKind `json:"kind"`
	Email  string   `json:"email"`
	Name   string   `json:"name"`
	Role   Role     `json:"role"`
	Secret string   `json:"secret,omitempty"`
	URI    string   `json:"uri,omitempty"`
}

// OpenLink shows what a link is for. The secret is made on the first look
// and stays the same, so reloading does not spoil a scanned code.
func (s *Service) OpenLink(ctx context.Context, token string) (LinkView, error) {
	l, err := s.link(ctx, token)
	if err != nil {
		return LinkView{}, err
	}
	v := LinkView{Kind: l.Kind, Email: l.Email, Name: l.Name, Role: l.Role}
	if l.Kind == LinkPassword {
		return v, nil
	}
	if l.TOTPSealed == nil {
		sealed, _, err := s.NewUserSecret()
		if err != nil {
			return LinkView{}, err
		}
		if err := s.people.SetLinkSecret(ctx, l.ID, sealed); err != nil {
			return LinkView{}, err
		}
		// Read back: two windows may have opened the link together.
		if l, err = s.link(ctx, token); err != nil {
			return LinkView{}, err
		}
	}
	plain, err := s.keys.Open(l.TOTPSealed)
	if err != nil {
		return LinkView{}, err
	}
	v.Secret, v.URI = auth.SecretString(plain), auth.OTPAuthURI("goycheashig.az", l.Email, plain)
	return v, nil
}

// UseLink does what the link is for: makes the account, or changes the
// phone or the password. The wrong code or password counts, and five close
// the link. With a new authenticator come new recovery codes, shown once.
func (s *Service) UseLink(ctx context.Context, token, name, password, code string) (codes []string, err error) {
	l, err := s.link(ctx, token)
	if err != nil {
		return nil, err
	}
	name, err = cleanName(name)
	if err != nil {
		return nil, err
	}
	sealed := l.TOTPSealed
	var user User
	if l.UserID != "" {
		if user, err = s.acc.UserByID(ctx, l.UserID); err != nil {
			return nil, err
		}
		if !user.Active {
			return nil, errLink
		}
	}
	wrong := func() error {
		if err := s.people.LinkFailed(ctx, l.ID); err != nil {
			return err
		}
		s.audit(ctx, AuditEntry{ActorEmail: l.Email, Action: "link_failed", EntityKind: "user", EntityID: l.UserID})
		return ErrInvalidCredentials
	}
	// Who asks for a new phone must know the password, and the other way
	// round: a link alone, sent to the wrong person, opens nothing.
	last := int64(0)
	if l.Kind == LinkTOTP && !auth.VerifyPassword(user.PasswordHash, password) {
		return nil, wrong()
	}
	if l.Kind == LinkPassword {
		sealed, last = user.TOTPSealed, user.TOTPLastStep
	}
	hash := ""
	if l.Kind != LinkTOTP {
		if hash, err = auth.HashPassword(password); err != nil {
			return nil, ValidationError{err.Error()}
		}
	}
	if sealed == nil {
		return nil, errLink // never opened: nobody has the secret
	}
	secret, err := s.keys.Open(sealed)
	if err != nil {
		return nil, err
	}
	if _, ok := auth.VerifyTOTP(secret, code, s.now(), last); !ok {
		return nil, wrong()
	}
	if err := s.people.UseLink(ctx, l.ID, s.now()); err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, errLink
		}
		return nil, err
	}
	e := AuditEntry{ActorEmail: l.Email, EntityKind: "user", EntityID: l.UserID}
	switch l.Kind {
	case LinkInvite:
		id, err := s.acc.CreateUser(ctx, l.Email, hash, sealed, l.Role)
		if err != nil {
			return nil, err
		}
		if name == "" {
			name = l.Name
		}
		if err := s.people.SetProfileName(ctx, id, name, s.now()); err != nil {
			return nil, err
		}
		e.Action, e.ActorID, e.EntityID = "user_joined", id, id
		e.Diff = map[string]any{"email": l.Email, "role": l.Role}
	case LinkTOTP:
		if err := s.acc.SetTOTP(ctx, l.Email, sealed); err != nil {
			return nil, err
		}
		e.Action = "totp_changed"
	case LinkPassword:
		if err := s.acc.SetPassword(ctx, l.Email, hash); err != nil {
			return nil, err
		}
		e.Action = "password_changed"
		s.notify(ctx, l.Email, letterPassword)
	}
	if l.UserID != "" {
		if err := s.acc.DeleteUserSessions(ctx, l.UserID); err != nil {
			return nil, err
		}
	}
	if l.Kind != LinkPassword {
		if codes, err = s.newRecoveryCodes(ctx, e.EntityID); err != nil {
			return nil, err
		}
	}
	return codes, s.acc.Audit(ctx, e)
}

// --- the editor's own profile ----------------------------------------------

// Me is the profile page (A18).
type Me struct {
	Name     string        `json:"name"`
	Email    string        `json:"email"`
	Role     Role          `json:"role"`
	Avatar   bool          `json:"avatar"`
	Sessions []SessionInfo `json:"sessions"`
	// RecoveryLeft is how many recovery codes still work.
	RecoveryLeft int `json:"recoveryLeft"`
}

// Me returns the signed-in editor's own profile.
func (s *Service) Me(ctx context.Context, p Principal) (Me, error) {
	if s.people == nil {
		return Me{}, ErrUnavailable
	}
	all, err := s.people.Profiles(ctx)
	if err != nil {
		return Me{}, err
	}
	list, err := s.people.Sessions(ctx, p.UserID)
	if err != nil {
		return Me{}, err
	}
	live := []SessionInfo{}
	for _, x := range list {
		if s.now().Sub(x.LastSeenAt) > IdleTimeout {
			continue
		}
		x.Current = bytes.Equal(x.TokenHash, p.tokenHash)
		live = append(live, x)
	}
	left, err := s.acc.RecoveryCodesLeft(ctx, p.UserID)
	if err != nil {
		return Me{}, err
	}
	return Me{RecoveryLeft: left, Name: all[p.UserID].Name, Email: p.Email, Role: p.Role, Avatar: all[p.UserID].HasAvatar, Sessions: live}, nil
}

// SetMyName changes how the others see the editor.
func (s *Service) SetMyName(ctx context.Context, p Principal, name string) error {
	if s.people == nil {
		return ErrUnavailable
	}
	name, err := cleanName(name)
	if err != nil {
		return err
	}
	if err := s.people.SetProfileName(ctx, p.UserID, name, s.now()); err != nil {
		return err
	}
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "profile_changed", EntityKind: "user", EntityID: p.UserID, Diff: map[string]any{"name": name}})
}

// ChangePassword needs the old one; a wrong old password counts as a failed
// sign-in. The other devices are signed out.
func (s *Service) ChangePassword(ctx context.Context, p Principal, old, next string) error {
	if s.people == nil {
		return ErrUnavailable
	}
	u, err := s.acc.UserByID(ctx, p.UserID)
	if err != nil {
		return err
	}
	if u.LockedUntil != nil && s.now().Before(*u.LockedUntil) {
		return ErrLocked
	}
	if !auth.VerifyPassword(u.PasswordHash, old) {
		if err := s.fail(ctx, u, true, p.IPKey, s.now()); err != nil {
			return err
		}
		return ValidationError{"the old password is wrong"}
	}
	hash, err := auth.HashPassword(next)
	if err != nil {
		return ValidationError{err.Error()}
	}
	if err := s.acc.SetPassword(ctx, u.Email, hash); err != nil {
		return err
	}
	if err := s.people.EndOtherSessions(ctx, p.UserID, p.tokenHash); err != nil {
		return err
	}
	s.notify(ctx, u.Email, letterPassword)
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "password_changed", EntityKind: "user", EntityID: p.UserID})
}

// EndSession signs one of the editor's own devices out.
func (s *Service) EndSession(ctx context.Context, p Principal, id string) error {
	if s.people == nil {
		return ErrUnavailable
	}
	if err := s.people.EndSession(ctx, p.UserID, id); err != nil {
		return err
	}
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "session_ended", EntityKind: "user", EntityID: p.UserID})
}

const avatarSide = 256

// SetAvatar takes a small JPEG (the browser cuts it) and draws it again: the
// file that is served was made here, with nothing else in it. nil removes.
func (s *Service) SetAvatar(ctx context.Context, p Principal, raw []byte) error {
	if s.people == nil {
		return ErrUnavailable
	}
	var out []byte
	if raw != nil {
		bad := ValidationError{"avatar: a JPEG up to 512×512"}
		cfg, err := jpeg.DecodeConfig(bytes.NewReader(raw))
		if err != nil || cfg.Width > 512 || cfg.Height > 512 || cfg.Width < 32 || cfg.Height < 32 {
			return bad
		}
		img, err := jpeg.Decode(bytes.NewReader(raw))
		if err != nil {
			return bad
		}
		side := min(avatarSide, cfg.Width, cfg.Height)
		small := image.NewRGBA(image.Rect(0, 0, side, side))
		from := min(cfg.Width, cfg.Height)
		dx, dy := img.Bounds().Min.X+(cfg.Width-from)/2, img.Bounds().Min.Y+(cfg.Height-from)/2
		for y := range side {
			for x := range side {
				small.Set(x, y, img.At(dx+x*from/side, dy+y*from/side))
			}
		}
		var b bytes.Buffer
		if err := jpeg.Encode(&b, small, &jpeg.Options{Quality: 82}); err != nil {
			return err
		}
		out = b.Bytes()
	}
	return s.people.SetAvatar(ctx, p.UserID, out, s.now())
}

// Avatar returns the picture of an editor, for the team only.
func (s *Service) Avatar(ctx context.Context, userID string) ([]byte, error) {
	if s.people == nil {
		return nil, ErrNotFound
	}
	return s.people.Avatar(ctx, userID)
}

// NameSession remembers the device of a new session: «Chrome · Windows»,
// never the whole User-Agent.
func (s *Service) NameSession(ctx context.Context, p Principal, userAgent string) {
	if s.people == nil {
		return
	}
	if err := s.people.NameSession(ctx, p.tokenHash, deviceName(userAgent)); err != nil {
		s.logger.WarnContext(ctx, "session name", "err", err)
	}
}

func deviceName(ua string) string {
	pick := func(list [][2]string) string {
		for _, x := range list {
			if strings.Contains(ua, x[0]) {
				return x[1]
			}
		}
		return ""
	}
	browser := pick([][2]string{{"Edg", "Edge"}, {"OPR/", "Opera"}, {"YaBrowser", "Yandex"}, {"SamsungBrowser", "Samsung Internet"}, {"Firefox", "Firefox"}, {"FxiOS", "Firefox"}, {"CriOS", "Chrome"}, {"Chrome", "Chrome"}, {"Safari", "Safari"}})
	system := pick([][2]string{{"iPhone", "iPhone"}, {"iPad", "iPad"}, {"Android", "Android"}, {"Windows", "Windows"}, {"Mac OS", "macOS"}, {"CrOS", "ChromeOS"}, {"Linux", "Linux"}})
	return strings.Trim(browser+" · "+system, " ·")
}

// named fills in the names of the editors.
func (s *Service) named(ctx context.Context, list []UserInfo) ([]UserInfo, error) {
	if s.people == nil {
		return list, nil
	}
	all, err := s.people.Profiles(ctx)
	if err != nil {
		return nil, err
	}
	for i := range list {
		list[i].Name, list[i].Avatar = all[list[i].ID].Name, all[list[i].ID].HasAvatar
	}
	return list, nil
}
