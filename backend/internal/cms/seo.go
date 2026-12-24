package cms

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// SEO overrides the generated <title>, description and Open Graph image of
// an item's page; NoIndex keeps the page out of search engines and the
// sitemap. Empty fields fall back to the generated values.
type SEO struct {
	Title       *string `json:"title"`
	Description *string `json:"description"`
	OGImage     *string `json:"ogImage"`
	NoIndex     bool    `json:"noindex"`
}

func (s SEO) empty() bool {
	return s.Title == nil && s.Description == nil && s.OGImage == nil && !s.NoIndex
}

// SEOEntry is the SEO of one item with its public slug (sitemap, heads).
type SEOEntry struct {
	Kind domain.Kind
	ID   string
	Slug string
	SEO  SEO
}

// Redirect is one permanent (301) redirect of a site path.
type Redirect struct {
	ID         int64     `json:"id"`
	From       string    `json:"from"`
	To         string    `json:"to"`
	Note       *string   `json:"note"`
	ActorEmail string    `json:"actorEmail"`
	CreatedAt  time.Time `json:"createdAt"`
}

// SEOStore keeps SEO overrides and redirects.
type SEOStore interface {
	SEO(ctx context.Context, kind domain.Kind, id string) (SEO, error)    // zero SEO when none
	PutSEO(ctx context.Context, kind domain.Kind, id string, s SEO) error // empty deletes
	AllSEO(ctx context.Context) ([]SEOEntry, error)
	Redirects(ctx context.Context) ([]Redirect, error) // all of them
	RedirectPage(ctx context.Context, pg Paging) ([]Redirect, error)
	CountRedirects(ctx context.Context) (int, error)
	AddRedirect(ctx context.Context, r Redirect) (int64, error) // upsert by From
	DeleteRedirect(ctx context.Context, id int64) error         // ErrNotFound
}

// redirectCache is the redirect table in memory for the public site. It is
// reloaded after every change and at most a minute after the last load.
type redirectCache struct {
	mu     sync.RWMutex
	byFrom map[string]string
	loaded time.Time
}

// SetSEOStore turns on SEO overrides and redirects.
func (s *Service) SetSEOStore(st SEOStore) {
	s.seo = st
	s.redirects = &redirectCache{}
	s.seoCache = &seoCache{}
}

// MaxRedirects bounds the redirect table and its in-memory copy.
const MaxRedirects = 5000

const (
	maxSEOTitle       = 120
	maxSEODescription = 300
)

func validateSEO(v SEO) error {
	if v.Title != nil && (utf8.RuneCountInString(*v.Title) > maxSEOTitle || strings.ContainsAny(*v.Title, "<>")) {
		return ValidationError{fmt.Sprintf("seo.title: up to %d characters, no < >", maxSEOTitle)}
	}
	if v.Description != nil && (utf8.RuneCountInString(*v.Description) > maxSEODescription || strings.ContainsAny(*v.Description, "<>")) {
		return ValidationError{fmt.Sprintf("seo.description: up to %d characters, no < >", maxSEODescription)}
	}
	if v.OGImage != nil {
		u, err := url.Parse(*v.OGImage)
		ok := err == nil && len(*v.OGImage) <= 500 &&
			((u.Scheme == "https" && u.Host != "") || (u.Scheme == "" && u.Host == "" && strings.HasPrefix(u.Path, "/") && !strings.HasPrefix(*v.OGImage, "//")))
		if !ok {
			return ValidationError{"seo.ogImage: an https:// address or a site path starting with /"}
		}
	}
	return nil
}

// normSEO trims the fields and turns empty strings into nil.
func normSEO(v SEO) SEO {
	trim := func(p *string) *string {
		if p == nil {
			return nil
		}
		t := strings.TrimSpace(*p)
		if t == "" {
			return nil
		}
		return &t
	}
	return SEO{Title: trim(v.Title), Description: trim(v.Description), OGImage: trim(v.OGImage), NoIndex: v.NoIndex}
}

// load is content.Get plus the item's SEO.
func (s *Service) load(ctx context.Context, kind domain.Kind, id string) (ItemDoc, error) {
	d, err := s.content.Get(ctx, kind, id)
	d.SEO, d.Work = nil, nil // the item store does not keep them
	if err != nil {
		return d, err
	}
	w, err := s.content.Work(ctx, kind, id)
	if err != nil {
		return ItemDoc{}, err
	}
	if w.Assignee != nil || len(w.Tags) > 0 {
		d.Work = &w
	}
	if s.seo == nil {
		return d, nil
	}
	v, err := s.seo.SEO(ctx, kind, id)
	if err != nil {
		return ItemDoc{}, err
	}
	if !v.empty() {
		d.SEO = &v
	}
	return d, nil
}

// putSEO stores the SEO of a saved document and returns the audit diff.
func (s *Service) putSEO(ctx context.Context, doc ItemDoc, old *SEO) (map[string]any, error) {
	if s.seo == nil || doc.SEO == nil {
		return nil, nil
	}
	v := normSEO(*doc.SEO)
	if err := s.seo.PutSEO(ctx, doc.Kind, doc.ID, v); err != nil {
		return nil, err
	}
	s.seoCache.invalidate()
	was := SEO{}
	if old != nil {
		was = *old
	}
	a, _ := json.Marshal(was) // plain struct: cannot fail
	b, _ := json.Marshal(v)
	if string(a) == string(b) {
		return nil, nil
	}
	return map[string]any{"seo": []any{json.RawMessage(a), json.RawMessage(b)}}, nil
}

func slugOf(raw json.RawMessage) string {
	var f struct {
		Slug string `json:"slug"`
	}
	_ = json.Unmarshal(raw, &f) // stored fields are valid JSON
	return f.Slug
}

// slugMoved adds a 301 from an item's old page to its new one.
func (s *Service) slugMoved(ctx context.Context, p Principal, kind domain.Kind, oldSlug, newSlug string) error {
	if s.seo == nil || oldSlug == newSlug {
		return nil
	}
	from, ok1 := domain.PublicPath(kind, oldSlug)
	to, ok2 := domain.PublicPath(kind, newSlug)
	if !ok1 || !ok2 {
		return nil
	}
	s.seoCache.invalidate() // the override now lives under the new slug
	note := "slug: " + oldSlug + " → " + newSlug
	_, err := s.addRedirect(ctx, p, Redirect{From: from, To: to, Note: &note})
	return err
}

// --- redirect manager --------------------------------------------------

func (s *Service) seoOK() error {
	if err := s.contentOK(); err != nil {
		return err
	}
	if s.seo == nil {
		return ErrUnavailable
	}
	return nil
}

func cleanPath(p string) (string, bool) {
	// Site paths only: a full address, even of this site, could point
	// anywhere, and "//host" is a full address to a browser.
	p = strings.TrimSpace(p)
	if !strings.HasPrefix(p, "/") || strings.HasPrefix(p, "//") || len(p) > 300 || strings.ContainsAny(p, "#\\ \t\n") {
		return "", false
	}
	if len(p) > 1 {
		p = strings.TrimRight(p, "/")
	}
	return p, true
}

// Redirects lists redirects by the old address.
func (s *Service) Redirects(ctx context.Context, p Principal, pg Paging) (PageOf[Redirect], error) {
	if err := s.seoOK(); err != nil {
		return PageOf[Redirect]{}, err
	}
	if err := Require(p, ActSEO); err != nil {
		return PageOf[Redirect]{}, err
	}
	items, err := s.seo.RedirectPage(ctx, pg)
	if err != nil {
		return PageOf[Redirect]{}, err
	}
	total, err := s.seo.CountRedirects(ctx)
	return pageOf(items, total, pg), err
}

// AddRedirect adds or replaces the redirect of r.From.
func (s *Service) AddRedirect(ctx context.Context, p Principal, r Redirect) (Redirect, error) {
	if err := s.seoOK(); err != nil {
		return Redirect{}, err
	}
	if err := Require(p, ActSEO); err != nil {
		return Redirect{}, err
	}
	return s.addRedirect(ctx, p, r)
}

// addRedirect keeps the table flat: a new target that is itself redirected
// is followed to its end, older redirects to r.From are pointed at the new
// end, and a loop is refused. Query strings stay on the target only.
func (s *Service) addRedirect(ctx context.Context, p Principal, r Redirect) (Redirect, error) {
	from, ok := cleanPath(r.From)
	if !ok || strings.Contains(from, "?") {
		return Redirect{}, ValidationError{"from: a site path starting with /, without ? or #"}
	}
	to, ok := cleanPath(r.To)
	if !ok {
		return Redirect{}, ValidationError{"to: a site path starting with /"}
	}
	if strings.HasPrefix(from, "/api/") || from == "/api" || strings.HasPrefix(from, "/assets/") || strings.HasPrefix(from, "/cms") {
		return Redirect{}, ValidationError{"from: /api, /assets and /cms cannot be redirected"}
	}
	if r.Note != nil && len(*r.Note) > 300 {
		return Redirect{}, ValidationError{"note: up to 300 characters"}
	}
	all, err := s.seo.Redirects(ctx)
	if err != nil {
		return Redirect{}, err
	}
	// Bounded table, bounded in-memory copy (M4.1): ~100 bytes a row.
	if len(all) >= MaxRedirects {
		return Redirect{}, ValidationError{fmt.Sprintf("at most %d redirects", MaxRedirects)}
	}
	next := map[string]string{}
	for _, x := range all {
		next[x.From] = x.To
	}
	end := to
	for i := 0; i <= len(all); i++ {
		t, ok := next[pathOnly(end)]
		if !ok {
			break
		}
		end = t
	}
	if pathOnly(end) == from {
		return Redirect{}, ValidationError{"this redirect would make a loop"}
	}
	r.From, r.To, r.ActorEmail, r.CreatedAt = from, end, p.Email, s.now()
	id, err := s.seo.AddRedirect(ctx, r)
	if err != nil {
		return Redirect{}, err
	}
	r.ID = id
	for _, x := range all {
		if x.To == from || pathOnly(x.To) == from {
			x.To, x.ActorEmail, x.CreatedAt = end, p.Email, s.now()
			if _, err := s.seo.AddRedirect(ctx, x); err != nil {
				return Redirect{}, err
			}
		}
	}
	if err := s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "redirect_added",
		EntityKind: "redirect", EntityID: from, Diff: map[string]any{"to": end}}); err != nil {
		return Redirect{}, err
	}
	s.redirects.invalidate()
	return r, nil
}

func pathOnly(p string) string {
	if i := strings.IndexByte(p, '?'); i >= 0 {
		return p[:i]
	}
	return p
}

// DeleteRedirect removes a redirect.
func (s *Service) DeleteRedirect(ctx context.Context, p Principal, id int64) error {
	if err := s.seoOK(); err != nil {
		return err
	}
	if err := Require(p, ActSEO); err != nil {
		return err
	}
	if err := s.seo.DeleteRedirect(ctx, id); err != nil {
		return err
	}
	s.redirects.invalidate()
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "redirect_deleted",
		EntityKind: "redirect", EntityID: fmt.Sprint(id)})
}

func (c *redirectCache) invalidate() {
	c.mu.Lock()
	c.loaded = time.Time{}
	c.mu.Unlock()
}

// Redirect returns the 301 target of a site path, for the public site.
func (s *Service) Redirect(ctx context.Context, path string) (string, bool) {
	if s == nil || s.seo == nil {
		return "", false
	}
	c := s.redirects
	c.mu.RLock()
	fresh := !c.loaded.IsZero() && s.now().Sub(c.loaded) < time.Minute
	m := c.byFrom
	c.mu.RUnlock()
	if !fresh {
		all, err := s.seo.Redirects(ctx)
		if err == nil {
			m = make(map[string]string, len(all))
			for _, r := range all {
				m[r.From] = r.To
			}
			c.mu.Lock()
			c.byFrom, c.loaded = m, s.now()
			c.mu.Unlock()
		} else {
			s.logger.Warn("redirects not loaded", "err", err)
		}
	}
	if len(path) > 1 {
		path = strings.TrimRight(path, "/")
	}
	to, ok := m[path]
	return to, ok
}

// AllSEO returns every SEO override (public heads, sitemap).
func (s *Service) AllSEO(ctx context.Context) ([]SEOEntry, error) {
	if s == nil || s.seo == nil {
		return nil, nil
	}
	return s.seo.AllSEO(ctx)
}

// Audit records an editor's action that happens outside package cms (the
// sitemap rebuild in the HTTP layer).
func (s *Service) Audit(ctx context.Context, p Principal, action string, diff map[string]any) error {
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: action, Diff: diff})
}

// seoCache is AllSEO by kind/slug for the public heads; reloaded after an
// editor changes an item and at most a minute after the last load.
type seoCache struct {
	mu     sync.RWMutex
	bySlug map[string]SEO
	loaded time.Time
}

func (c *seoCache) invalidate() {
	c.mu.Lock()
	c.loaded = time.Time{}
	c.mu.Unlock()
}

// SEOFor returns the SEO override of the page of kind/slug, for the public
// per-route head.
func (s *Service) SEOFor(ctx context.Context, kind domain.Kind, slug string) (SEO, bool) {
	if s == nil || s.seo == nil {
		return SEO{}, false
	}
	c := s.seoCache
	c.mu.RLock()
	fresh := !c.loaded.IsZero() && s.now().Sub(c.loaded) < time.Minute
	m := c.bySlug
	c.mu.RUnlock()
	if !fresh {
		all, err := s.seo.AllSEO(ctx)
		if err != nil {
			s.logger.Warn("seo overrides not loaded", "err", err)
		} else {
			m = make(map[string]SEO, len(all))
			for _, e := range all {
				m[string(e.Kind)+"/"+e.Slug] = e.SEO
			}
			c.mu.Lock()
			c.bySlug, c.loaded = m, s.now()
			c.mu.Unlock()
		}
	}
	v, ok := m[string(kind)+"/"+slug]
	return v, ok
}

// noPage are the kinds without a page of their own.
var noPage = []domain.Kind{domain.KindSource, domain.KindGlossary, domain.KindNotation, domain.KindImage}

// AutoDescribed counts the published pages without a description of their
// own: the site makes one from the text.
func (s *Service) AutoDescribed(ctx context.Context) (int, error) {
	if s.seo == nil || s.settings == nil {
		return 0, nil
	}
	counts, err := s.settings.WorkflowCounts(ctx)
	if err != nil {
		return 0, err
	}
	n := 0
	for k, by := range counts {
		if !slices.Contains(noPage, k) {
			n += by[domain.WfPublished]
		}
	}
	own, err := s.seo.AllSEO(ctx)
	if err != nil {
		return 0, err
	}
	for _, e := range own {
		if e.SEO.Description == nil || slices.Contains(noPage, e.Kind) {
			continue
		}
		doc, err := s.content.Get(ctx, e.Kind, e.ID)
		if errors.Is(err, ErrNotFound) {
			continue
		}
		if err != nil {
			return 0, err
		}
		if doc.Workflow == domain.WfPublished {
			n--
		}
	}
	return n, nil
}
