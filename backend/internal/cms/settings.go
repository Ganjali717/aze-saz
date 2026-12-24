package cms

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"net/mail"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// SettingsStore keeps one JSON document per settings key (site, menu,
// footer, topbar, home, texts, pages).
type SettingsStore interface {
	Setting(ctx context.Context, key string) (Setting, error) // ErrNotFound
	PutSetting(ctx context.Context, key string, value json.RawMessage, actor string, at time.Time) error
	WorkflowCounts(ctx context.Context) (map[domain.Kind]map[domain.Workflow]int, error)
}

// Setting is one stored settings document.
type Setting struct {
	Value      json.RawMessage `json:"value"`
	UpdatedAt  time.Time       `json:"updatedAt"`
	ActorEmail string          `json:"actorEmail"`
}

// SetSettingsStore turns on site settings, the dashboard counts and the
// public /site document.
func (s *Service) SetSettingsStore(st SettingsStore) {
	s.settings = st
	s.public = &publicCache{}
}

// SiteSettings are the contacts, socials, announcement banner and
// maintenance mode of the portal. Login policy, CSP, CORS, rate limits and
// secrets are deliberately not here: they stay in env and code.
type SiteSettings struct {
	General     General     `json:"general"`
	Contacts    Contacts    `json:"contacts"`
	Socials     []Social    `json:"socials"`
	Banner      Banner      `json:"banner"`
	Maintenance Maintenance `json:"maintenance"`
	Saz         Saz         `json:"saz"`
	Lineage     LineageShow `json:"lineage"`
}

// LineageShow says which links of the lineage the site shows.
type LineageShow struct {
	// HideUnproven leaves out links that are not confirmed by a source;
	// otherwise they are drawn dashed.
	HideUnproven bool `json:"hideUnproven"`
}

// Saz is how the three courses of the playable 3D saz are tuned.
type Saz struct {
	// Base is the pitch of the open first course, a MIDI number.
	Base    int         `json:"base"`
	Tunings []SazTuning `json:"tunings"`
}

// SazTuning: Steps are semitones from the first course to each of the three.
type SazTuning struct {
	Name      string `json:"name"`
	Steps     [3]int `json:"steps"`
	Confirmed bool   `json:"confirmed"` // by the editorial board
}

// defaultSaz gives the model something to sound with. The names are of the
// brief (EM 24.12); nobody has given the intervals, so they are placeholders
// and stand unconfirmed until an editor sets them.
func defaultSaz() Saz {
	return Saz{Base: 57, Tunings: []SazTuning{
		{Name: "Ayaq", Steps: [3]int{0, -5, -7}}, {Name: "Dübeyt", Steps: [3]int{0, -7, -5}}, {Name: "Misri", Steps: [3]int{0, -5, -12}},
	}}
}

func (z *Saz) normalize() error {
	if z.Base == 0 && len(z.Tunings) == 0 {
		*z = defaultSaz()
	}
	if z.Base < 40 || z.Base > 76 {
		return ValidationError{"saz.base: from 40 to 76"}
	}
	if len(z.Tunings) < 1 || len(z.Tunings) > 12 {
		return ValidationError{"saz.tunings: from 1 to 12"}
	}
	seen := map[string]bool{}
	for i := range z.Tunings {
		t := &z.Tunings[i]
		t.Name = strings.TrimSpace(t.Name)
		if t.Name == "" || !plain(t.Name, 40) || seen[t.Name] {
			return ValidationError{fmt.Sprintf("saz.tunings[%d]: a name of its own, up to 40 characters", i)}
		}
		seen[t.Name] = true
		for _, n := range t.Steps {
			if n < -24 || n > 24 {
				return ValidationError{fmt.Sprintf("saz.tunings[%d]: steps from -24 to 24", i)}
			}
		}
	}
	return nil
}

// General are short texts of the frame; empty keeps the built-in ones. The
// name of the portal is not here: it is part of the search titles, the
// manifest and the icons made with the site.
type General struct {
	Topline *string `json:"topline"` // the strip above the header
	Slogan  *string `json:"slogan"`  // under the name
}

// Contacts fill the «Kontaktlar» panel of the «Əlaqə» page.
type Contacts struct {
	Email   *string `json:"email"`
	Phone   *string `json:"phone"`
	Address *string `json:"address"`
}

// Social is one profile of the portal on a social network.
type Social struct {
	Network string `json:"network"`
	URL     string `json:"url"`
}

// Networks lists the accepted social networks.
var Networks = []string{"facebook", "instagram", "youtube", "telegram", "tiktok", "x", "whatsapp", "linkedin", "website"}

// Banner is the announcement strip above the page content.
type Banner struct {
	Active bool       `json:"active"`
	Text   string     `json:"text"`
	Link   *string    `json:"link"`
	Level  string     `json:"level"` // info | warning
	Until  *time.Time `json:"until"`
}

// Maintenance closes the public site (HTTP 503 with a message); the CMS
// and its API stay open.
type Maintenance struct {
	On      bool    `json:"on"`
	Message *string `json:"message"`
}

var phoneRe = regexp.MustCompile(`^\+?[0-9 ()\-]{5,30}$`)

func validLink(s string) bool {
	if strings.HasPrefix(s, "/") {
		return !strings.HasPrefix(s, "//") && !strings.ContainsAny(s, " \\")
	}
	u, err := url.Parse(s)
	return err == nil && u.Scheme == "https" && u.Host != ""
}

func plain(s string, max int) bool {
	return utf8.RuneCountInString(s) <= max && !strings.ContainsAny(s, "<>")
}

func (v *SiteSettings) normalize() error {
	trim := func(p **string) {
		if *p != nil {
			t := strings.TrimSpace(**p)
			if t == "" {
				*p = nil
			} else {
				*p = &t
			}
		}
	}
	trim(&v.General.Topline)
	trim(&v.General.Slogan)
	for _, x := range []*string{v.General.Topline, v.General.Slogan} {
		if x != nil && !plain(*x, 80) {
			return ValidationError{"general: up to 80 characters, no < >"}
		}
	}
	trim(&v.Contacts.Email)
	trim(&v.Contacts.Phone)
	trim(&v.Contacts.Address)
	trim(&v.Banner.Link)
	trim(&v.Maintenance.Message)
	v.Banner.Text = strings.TrimSpace(v.Banner.Text)
	if e := v.Contacts.Email; e != nil {
		if a, err := mail.ParseAddress(*e); err != nil || a.Address != *e || len(*e) > 254 {
			return ValidationError{"contacts.email: an e-mail address"}
		}
	}
	if p := v.Contacts.Phone; p != nil && !phoneRe.MatchString(*p) {
		return ValidationError{"contacts.phone: digits, spaces, + ( ) -"}
	}
	if a := v.Contacts.Address; a != nil && !plain(*a, 200) {
		return ValidationError{"contacts.address: up to 200 characters, no < >"}
	}
	if len(v.Socials) > 10 {
		return ValidationError{"socials: up to 10"}
	}
	for i, x := range v.Socials {
		known := false
		for _, n := range Networks {
			known = known || n == x.Network
		}
		u, err := url.Parse(x.URL)
		if !known || err != nil || u.Scheme != "https" || u.Host == "" || len(x.URL) > 300 {
			return ValidationError{fmt.Sprintf("socials[%d]: a known network and an https:// address", i)}
		}
	}
	if v.Socials == nil {
		v.Socials = []Social{}
	}
	if v.Banner.Level == "" {
		v.Banner.Level = "info"
	}
	if v.Banner.Level != "info" && v.Banner.Level != "warning" {
		return ValidationError{"banner.level: info or warning"}
	}
	if !plain(v.Banner.Text, 200) || (v.Banner.Active && v.Banner.Text == "") {
		return ValidationError{"banner.text: 1–200 characters, no < >"}
	}
	if l := v.Banner.Link; l != nil && (!validLink(*l) || len(*l) > 300) {
		return ValidationError{"banner.link: a site path starting with / or an https:// address"}
	}
	if m := v.Maintenance.Message; m != nil && !plain(*m, 300) {
		return ValidationError{"maintenance.message: up to 300 characters, no < >"}
	}
	return v.Saz.normalize()
}

func (s *Service) settingsOK() error {
	if err := s.contentOK(); err != nil {
		return err
	}
	if s.settings == nil {
		return ErrUnavailable
	}
	return nil
}

// readSetting decodes a stored document into v; a missing one leaves v.
func (s *Service) readSetting(ctx context.Context, key string, v any) (Setting, error) {
	st, err := s.settings.Setting(ctx, key)
	if err == ErrNotFound {
		return Setting{}, nil
	}
	if err != nil {
		return Setting{}, err
	}
	return st, json.Unmarshal(st.Value, v)
}

// writeSetting stores v under key, audits the change and refreshes the
// public document.
func (s *Service) writeSetting(ctx context.Context, p Principal, key string, old, v any) error {
	a, err := json.Marshal(old)
	if err != nil {
		return err
	}
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	if err := s.settings.PutSetting(ctx, key, b, p.Email, s.now()); err != nil {
		return err
	}
	s.public.invalidate()
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "settings_updated",
		EntityKind: "settings", EntityID: key, Diff: jsonDiff(a, b)})
}

// jsonDiff lists the top-level keys whose value changed, as [old, new].
func jsonDiff(a, b []byte) map[string]any {
	var ma, mb map[string]json.RawMessage
	_ = json.Unmarshal(a, &ma) // both come from json.Marshal of a struct
	_ = json.Unmarshal(b, &mb)
	out := map[string]any{}
	for k, vb := range mb {
		if va, ok := ma[k]; !ok || string(va) != string(vb) {
			out[k] = []any{ma[k], vb}
		}
	}
	return out
}

// SiteSettings returns the site settings (super_admin).
func (s *Service) SiteSettings(ctx context.Context, p Principal) (SiteSettings, Setting, error) {
	if err := s.settingsOK(); err != nil {
		return SiteSettings{}, Setting{}, err
	}
	if err := Require(p, ActSettings); err != nil {
		return SiteSettings{}, Setting{}, err
	}
	v := SiteSettings{Socials: []Social{}, Banner: Banner{Level: "info"}}
	st, err := s.readSetting(ctx, "site", &v)
	if v.Saz.Tunings == nil {
		v.Saz = defaultSaz()
	}
	return v, st, err
}

// SetSiteSettings replaces the site settings (super_admin).
func (s *Service) SetSiteSettings(ctx context.Context, p Principal, v SiteSettings) (SiteSettings, error) {
	if err := s.settingsOK(); err != nil {
		return SiteSettings{}, err
	}
	if err := Require(p, ActSettings); err != nil {
		return SiteSettings{}, err
	}
	if err := v.normalize(); err != nil {
		return SiteSettings{}, err
	}
	var old SiteSettings
	if _, err := s.readSetting(ctx, "site", &old); err != nil {
		return SiteSettings{}, err
	}
	if err := s.writeSetting(ctx, p, "site", old, v); err != nil {
		return SiteSettings{}, err
	}
	return v, nil
}

// --- public document -----------------------------------------------------

// PublicSite is what the public site reads from GET /site: contacts,
// socials, the banner while it is active, and maintenance mode.
type PublicSite struct {
	General     General     `json:"general"`
	Contacts    Contacts    `json:"contacts"`
	Socials     []Social    `json:"socials"`
	Banner      *Banner     `json:"banner"`
	Maintenance Maintenance `json:"maintenance"`
	Saz         Saz         `json:"saz"`
	Lineage     LineageShow `json:"-"` // for /lineage
	// Extra holds the other public settings documents (menu, footer,
	// topbar, home, texts) as stored.
	Extra map[string]json.RawMessage `json:"extra"`
	// Pages are the pages the owner has built: the name of each and, for
	// one of their own, its title.
	Pages map[string]*L10n `json:"pages"`

	themeCSS     string
	themeVersion int
}

type publicCache struct {
	mu     sync.Mutex
	doc    *PublicSite
	loaded time.Time
}

func (c *publicCache) invalidate() {
	c.mu.Lock()
	c.loaded = time.Time{}
	c.mu.Unlock()
}

// publicKeys are the settings documents the public site reads besides site.
var publicKeys = []string{"menu", "footer", "topbar", "home", "texts"}

// Public returns the public site document; it is cached for 30 seconds and
// refreshed after every settings change. Without settings it is empty.
func (s *Service) Public(ctx context.Context) (PublicSite, error) {
	empty := PublicSite{Saz: defaultSaz(), Socials: []Social{}, Extra: map[string]json.RawMessage{}, Pages: map[string]*L10n{}}
	if s == nil || s.settings == nil {
		return empty, nil
	}
	c := s.public
	c.mu.Lock()
	defer c.mu.Unlock()
	now := s.now()
	if c.doc == nil || now.Sub(c.loaded) > 30*time.Second {
		v := SiteSettings{Socials: []Social{}}
		if _, err := s.readSetting(ctx, "site", &v); err != nil {
			return empty, err
		}
		if v.Saz.Tunings == nil {
			v.Saz = defaultSaz()
		}
		doc := PublicSite{Saz: v.Saz, Lineage: v.Lineage, General: v.General, Contacts: v.Contacts, Socials: v.Socials, Maintenance: v.Maintenance, Extra: map[string]json.RawMessage{}, Pages: map[string]*L10n{}}
		if v.Banner.Active {
			b := v.Banner
			doc.Banner = &b
		}
		for _, k := range publicKeys {
			st, err := s.settings.Setting(ctx, k)
			if err == ErrNotFound {
				continue
			}
			if err != nil {
				return empty, err
			}
			doc.Extra[k] = st.Value
		}
		if err := s.addBuilt(ctx, &doc); err != nil {
			return empty, err
		}
		c.doc, c.loaded = &doc, now
	}
	out := *c.doc
	if out.Banner != nil && out.Banner.Until != nil && now.After(*out.Banner.Until) {
		out.Banner = nil // expired since the last load
	}
	return out, nil
}

// addBuilt puts what the site builder published into the public document.
func (s *Service) addBuilt(ctx context.Context, doc *PublicSite) error {
	if s.docs == nil {
		return nil
	}
	for k := range docKinds {
		delete(doc.Extra, k) // the builder's version counts, see migration 00025
	}
	docs, err := s.docs.SiteDocs(ctx)
	if err != nil {
		return err
	}
	for _, d := range docs {
		if d.Live == nil {
			continue
		}
		if name, ok := strings.CutPrefix(d.Key, "page:"); ok {
			var p PageDoc
			if err := json.Unmarshal(d.Live, &p); err != nil {
				return err
			}
			doc.Pages[name] = p.Title
			continue
		}
		if d.Key == "theme" {
			var t Theme
			if err := json.Unmarshal(d.Live, &t); err != nil {
				return err
			}
			doc.themeCSS, doc.themeVersion = t.CSS(), *d.Published
			continue
		}
		doc.Extra[d.Key] = d.Live
	}
	return nil
}

// PublicTheme returns the published theme as a style sheet and its version;
// 0 = the built-in look.
func (s *Service) PublicTheme(ctx context.Context) (string, int, error) {
	doc, err := s.Public(ctx)
	return doc.themeCSS, doc.themeVersion, err
}

// BuiltPages names the pages shown from the site builder.
func (s *Service) BuiltPages(ctx context.Context) []string {
	doc, err := s.Public(ctx)
	if err != nil {
		return nil
	}
	return slices.Sorted(maps.Keys(doc.Pages))
}

// Maintenance reports whether the public site is closed, and its message.
func (s *Service) Maintenance(ctx context.Context) (bool, string) {
	doc, err := s.Public(ctx)
	if err != nil || !doc.Maintenance.On {
		return false, ""
	}
	if doc.Maintenance.Message != nil {
		return true, *doc.Maintenance.Message
	}
	return true, ""
}

// --- dashboard -------------------------------------------------------------

// Dashboard is the CMS start page: what is waiting for whom.
type Dashboard struct {
	Workflow    map[domain.Workflow]int                 `json:"workflow"`
	ByKind      map[domain.Kind]map[domain.Workflow]int `json:"byKind"`
	NewInbox    *int                                    `json:"newInbox"`  // nil: no right
	Trash       *int                                    `json:"trash"`     // nil: no right
	Redirects   *int                                    `json:"redirects"` // nil: no right
	RecentAudit []AuditEntry                            `json:"recentAudit"`
	Settings    map[string]time.Time                    `json:"settingsUpdated,omitempty"`
	// YouTubeBroken: media whose YouTube video was unavailable at the last
	// daily check (media editors and up).
	YouTubeBroken []YouTubeBroken `json:"youtubeBroken,omitempty"`
}

// Dashboard collects the counts an editor may see.
func (s *Service) Dashboard(ctx context.Context, p Principal) (Dashboard, error) {
	if err := s.settingsOK(); err != nil {
		return Dashboard{}, err
	}
	if err := Require(p, ActRead); err != nil {
		return Dashboard{}, err
	}
	by, err := s.settings.WorkflowCounts(ctx)
	if err != nil {
		return Dashboard{}, err
	}
	d := Dashboard{Workflow: map[domain.Workflow]int{}, ByKind: by, RecentAudit: []AuditEntry{}}
	for _, m := range by {
		for wf, n := range m {
			d.Workflow[wf] += n
		}
	}
	if Can(p.Role, ActSubmissions) && s.inbox != nil {
		n, err := s.inbox.CountSubmissions(ctx, "", "yeni")
		if err != nil {
			return Dashboard{}, err
		}
		d.NewInbox = &n
	}
	if Can(p.Role, ActTrash) && s.hist != nil {
		n, err := s.hist.CountTrash(ctx)
		if err != nil {
			return Dashboard{}, err
		}
		d.Trash = &n
	}
	if Can(p.Role, ActSEO) && s.seo != nil {
		n, err := s.seo.CountRedirects(ctx)
		if err != nil {
			return Dashboard{}, err
		}
		d.Redirects = &n
	}
	if CanEditKind(p.Role, domain.KindMedia) {
		d.YouTubeBroken = s.youtubeBroken()
	}
	if Can(p.Role, ActAudit) {
		a, err := s.acc.ListAudit(ctx, AuditFilter{}, Paging{Page: 1, Size: 8})
		if err != nil {
			return Dashboard{}, err
		}
		d.RecentAudit = a
	}
	return d, nil
}
