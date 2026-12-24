package cms

import (
	"context"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"time"
)

// SiteDoc is a document of the site builder: a page («page:home»), the
// theme or a menu.
type SiteDoc struct {
	Key string `json:"key"`
	// Draft is what the editor works on; nil: the same as Live.
	Draft json.RawMessage `json:"draft"`
	// Live is what the site shows; nil: the built-in one.
	Live      json.RawMessage `json:"live"`
	Rev       int64           `json:"rev"`
	Published *int            `json:"published"`
	// HasDraft in lists, where the draft itself is left out.
	HasDraft   bool      `json:"hasDraft"`
	ActorEmail string    `json:"actorEmail"`
	UpdatedAt  time.Time `json:"updatedAt"`
}

// SiteVersion is a published state of a document.
type SiteVersion struct {
	N           int       `json:"n"`
	Note        string    `json:"note"`
	ActorEmail  string    `json:"actorEmail"`
	PublishedAt time.Time `json:"publishedAt"`
}

// SiteDocStore keeps the documents of the builder.
type SiteDocStore interface {
	SiteDocs(ctx context.Context) ([]SiteDoc, error)
	SiteDoc(ctx context.Context, key string) (SiteDoc, error) // ErrNotFound
	SiteVersions(ctx context.Context, key string) ([]SiteVersion, error)
	SiteVersion(ctx context.Context, key string, n int) (json.RawMessage, error) // ErrNotFound
	// PutSiteDraft saves over the state base (0: none yet); ErrStale when
	// somebody saved meanwhile.
	PutSiteDraft(ctx context.Context, key string, draft json.RawMessage, base int64, actor string, at time.Time) (int64, error)
	// PublishSite makes value the next version and what the site shows; nil
	// brings the built-in one back. ErrStale when the state is not base.
	PublishSite(ctx context.Context, key string, value json.RawMessage, base int64, note, actor string, at time.Time) (int, error)
	DropSiteDraft(ctx context.Context, key, actor string, at time.Time) error
	DeleteSiteDoc(ctx context.Context, key string) error // ErrNotFound
}

// SetSiteDocs turns on the site builder.
func (s *Service) SetSiteDocs(d SiteDocStore) { s.docs = d }

const maxSiteDoc = 256 << 10

var pageKeyRe = regexp.MustCompile(`^page:(?:[a-z][a-z0-9-]{0,60}|s/[a-z0-9]+(?:-[a-z0-9]+)*)$`)

// checkSiteDoc validates a document of the builder and returns it as it will
// be stored. final is the check before publishing.
func (s *Service) checkSiteDoc(ctx context.Context, key string, raw json.RawMessage, final bool) (json.RawMessage, error) {
	if len(raw) > maxSiteDoc {
		return nil, ValidationError{"value too long"}
	}
	var v any
	switch {
	case key == "theme":
		var t Theme
		if err := strictDecode(raw, &t); err != nil {
			return nil, err
		}
		if err := t.check(final); err != nil {
			return nil, err
		}
		v = t
	case strings.HasPrefix(key, "page:"):
		var p PageDoc
		if err := strictDecode(raw, &p); err != nil {
			return nil, err
		}
		if err := s.checkPage(ctx, key, &p, final); err != nil {
			return nil, err
		}
		v = p
	default:
		check, ok := docKinds[key]
		if !ok {
			return nil, ErrNotFound
		}
		var err error
		if v, err = check(raw); err != nil {
			return nil, err
		}
	}
	return json.Marshal(v)
}

func validSiteKey(key string) bool {
	_, menu := docKinds[key]
	return menu || key == "theme" || pageKeyRe.MatchString(key)
}

func (s *Service) docsOK(p Principal, key string) error {
	if err := Require(p, ActSettings); err != nil {
		return err
	}
	if s.docs == nil {
		return ErrUnavailable
	}
	if !validSiteKey(key) {
		return ErrNotFound
	}
	return nil
}

// ListSiteDocs lists the documents somebody has changed.
func (s *Service) ListSiteDocs(ctx context.Context, p Principal) ([]SiteDoc, error) {
	if err := s.docsOK(p, "theme"); err != nil {
		return nil, err
	}
	return s.docs.SiteDocs(ctx)
}

// GetSiteDoc returns a document with its versions; one nobody changed yet is
// empty with rev 0.
func (s *Service) GetSiteDoc(ctx context.Context, p Principal, key string) (SiteDoc, []SiteVersion, error) {
	if err := s.docsOK(p, key); err != nil {
		return SiteDoc{}, nil, err
	}
	d, err := s.docs.SiteDoc(ctx, key)
	if errors.Is(err, ErrNotFound) {
		d := SiteDoc{Key: key}
		// Menus saved before the builder existed.
		if _, ok := docKinds[key]; ok && s.settings != nil {
			if st, err := s.settings.Setting(ctx, key); err == nil {
				d.Live = st.Value
			}
		}
		return d, []SiteVersion{}, nil
	}
	if err != nil {
		return SiteDoc{}, nil, err
	}
	vs, err := s.docs.SiteVersions(ctx, key)
	return d, vs, err
}

// SaveSiteDraft keeps the editor's work; the site does not change.
func (s *Service) SaveSiteDraft(ctx context.Context, p Principal, key string, raw json.RawMessage, base int64) (int64, error) {
	if err := s.docsOK(p, key); err != nil {
		return 0, err
	}
	v, err := s.checkSiteDoc(ctx, key, raw, false)
	if err != nil {
		return 0, err
	}
	return s.docs.PutSiteDraft(ctx, key, v, base, p.Email, s.now())
}

// PublishSiteDoc shows the draft on the site.
func (s *Service) PublishSiteDoc(ctx context.Context, p Principal, key string, base int64) (int, error) {
	if err := s.docsOK(p, key); err != nil {
		return 0, err
	}
	d, err := s.docs.SiteDoc(ctx, key)
	if err != nil {
		return 0, err
	}
	if d.Draft == nil {
		return 0, ValidationError{"nothing to publish"}
	}
	return s.publishSite(ctx, p, key, d.Draft, d.Live, base, "")
}

func (s *Service) publishSite(ctx context.Context, p Principal, key string, value, old json.RawMessage, base int64, note string) (int, error) {
	// Checked again: an item may be gone, a colour may not be readable.
	v, err := s.checkSiteDoc(ctx, key, value, true)
	if err != nil {
		return 0, err
	}
	n, err := s.docs.PublishSite(ctx, key, v, base, note, p.Email, s.now())
	if err != nil {
		return 0, err
	}
	s.siteChanged()
	return n, s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "site_published",
		EntityKind: "site", EntityID: key, Diff: jsonDiff(orEmptyObject(old), v)})
}

func orEmptyObject(b json.RawMessage) json.RawMessage {
	if b == nil {
		return json.RawMessage(`{}`)
	}
	return b
}

// RestoreSiteVersion publishes version n again. An unfinished draft is given
// up: the owner asked for that state and no other.
func (s *Service) RestoreSiteVersion(ctx context.Context, p Principal, key string, n int, base int64) (int, error) {
	if err := s.docsOK(p, key); err != nil {
		return 0, err
	}
	d, err := s.docs.SiteDoc(ctx, key)
	if err != nil {
		return 0, err
	}
	v, err := s.docs.SiteVersion(ctx, key, n)
	if err != nil {
		return 0, err
	}
	return s.publishSite(ctx, p, key, v, d.Live, base, "restored")
}

// ResetSiteDoc brings the built-in look back; the versions stay.
func (s *Service) ResetSiteDoc(ctx context.Context, p Principal, key string, base int64) error {
	if err := s.docsOK(p, key); err != nil {
		return err
	}
	if strings.HasPrefix(key, "page:s/") {
		return ValidationError{"a page of your own has no built-in state"}
	}
	d, err := s.docs.SiteDoc(ctx, key)
	if err != nil {
		return err
	}
	if _, err := s.docs.PublishSite(ctx, key, nil, base, "", p.Email, s.now()); err != nil {
		return err
	}
	s.siteChanged()
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "site_reset",
		EntityKind: "site", EntityID: key, Diff: map[string]any{"version": []any{d.Published, nil}}})
}

// DropSiteDraft throws away what is not published.
func (s *Service) DropSiteDraft(ctx context.Context, p Principal, key string) error {
	if err := s.docsOK(p, key); err != nil {
		return err
	}
	return s.docs.DropSiteDraft(ctx, key, p.Email, s.now())
}

// DeleteSitePage removes a page the owner made.
func (s *Service) DeleteSitePage(ctx context.Context, p Principal, key string) error {
	if err := s.docsOK(p, key); err != nil {
		return err
	}
	if !strings.HasPrefix(key, "page:s/") {
		return ValidationError{"only a page of your own can be deleted"}
	}
	d, err := s.docs.SiteDoc(ctx, key)
	if err != nil {
		return err
	}
	if err := s.docs.DeleteSiteDoc(ctx, key); err != nil {
		return err
	}
	s.siteChanged()
	last := d.Draft
	if last == nil {
		last = d.Live
	}
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "site_page_deleted",
		EntityKind: "site", EntityID: key, Diff: map[string]any{"value": last}})
}

func (s *Service) siteChanged() {
	if s.public != nil {
		s.public.invalidate()
	}
}

// PublicPage returns the published document of a page; ErrNotFound: the
// built-in one, or no such page.
func (s *Service) PublicPage(ctx context.Context, key string) (PageDoc, error) {
	if s == nil || s.docs == nil || !pageKeyRe.MatchString(key) {
		return PageDoc{}, ErrNotFound
	}
	d, err := s.docs.SiteDoc(ctx, key)
	if err != nil {
		return PageDoc{}, err
	}
	if d.Live == nil {
		return PageDoc{}, ErrNotFound
	}
	var p PageDoc
	return p, json.Unmarshal(d.Live, &p)
}

// PreviewPage returns a page as the draft has it, for the builder.
func (s *Service) PreviewPage(ctx context.Context, p Principal, key string, raw json.RawMessage) (PageDoc, error) {
	if err := s.docsOK(p, key); err != nil {
		return PageDoc{}, err
	}
	v, err := s.checkSiteDoc(ctx, key, raw, false)
	if err != nil {
		return PageDoc{}, err
	}
	var doc PageDoc
	return doc, json.Unmarshal(v, &doc)
}
