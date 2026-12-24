package cms

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
)

// Editable navigation (M3 extended): the menu with its mega menus, the
// footer and the topbar. Each is a settings document the public site
// applies on top of its built-in navigation, so a section added in code
// still appears and an empty document changes nothing.

// L10n is a label in the portal languages; az is required, en and ru fall
// back to az.
type L10n struct {
	AZ string  `json:"az"`
	EN *string `json:"en,omitempty"`
	RU *string `json:"ru,omitempty"`
}

// NavLinkDoc is an editor-made link.
type NavLinkDoc struct {
	Label L10n   `json:"label"`
	To    string `json:"to"`
}

// MenuSection overrides one built-in section (id of the frontend nav
// model: ashiqs, havas, …) or adds a custom one (any other id, which then
// needs a label and a link). Order of sections is the order of the list.
type MenuSection struct {
	ID     string       `json:"id"`
	Hidden bool         `json:"hidden,omitempty"`
	Label  *L10n        `json:"label,omitempty"`
	To     *string      `json:"to,omitempty"`
	Hide   []string     `json:"hide,omitempty"` // built-in links (by target) left out of the mega menu
	Add    []NavLinkDoc `json:"add,omitempty"`  // links added to the mega menu
}

// MenuDoc is the "menu" settings document.
type MenuDoc struct {
	Sections []MenuSection `json:"sections"`
}

// FooterColumn is one link column of the footer.
type FooterColumn struct {
	Title L10n         `json:"title"`
	Links []NavLinkDoc `json:"links"`
}

// FooterDoc is the "footer" settings document; nil parts keep the built-in.
type FooterDoc struct {
	About   *L10n          `json:"about,omitempty"`
	Columns []FooterColumn `json:"columns,omitempty"`
}

// TopbarDoc is the "topbar" settings document; nil keeps the built-in links.
type TopbarDoc struct {
	Links []NavLinkDoc `json:"links,omitempty"`
}

var sectionIDRe = regexp.MustCompile(`^[a-z][a-z0-9-]{0,30}$`)

func (l *L10n) check(field string, max int) error {
	l.AZ = strings.TrimSpace(l.AZ)
	if l.AZ == "" || !plain(l.AZ, max) {
		return ValidationError{fmt.Sprintf("%s.az: 1–%d characters, no < >", field, max)}
	}
	for _, p := range []**string{&l.EN, &l.RU} {
		if *p == nil {
			continue
		}
		t := strings.TrimSpace(**p)
		if t == "" {
			*p = nil
			continue
		}
		if !plain(t, max) {
			return ValidationError{fmt.Sprintf("%s: up to %d characters, no < >", field, max)}
		}
		*p = &t
	}
	return nil
}

func checkLink(field, to string) error {
	if !validLink(to) || len(to) > 300 {
		return ValidationError{field + ": a site path starting with / or an https:// address"}
	}
	return nil
}

func checkLinks(field string, links []NavLinkDoc, max int) error {
	if len(links) > max {
		return ValidationError{fmt.Sprintf("%s: up to %d links", field, max)}
	}
	for i := range links {
		f := fmt.Sprintf("%s[%d]", field, i)
		if err := links[i].Label.check(f+".label", 60); err != nil {
			return err
		}
		links[i].To = strings.TrimSpace(links[i].To)
		if err := checkLink(f+".to", links[i].To); err != nil {
			return err
		}
	}
	return nil
}

func (d *MenuDoc) check() error {
	if len(d.Sections) > 16 {
		return ValidationError{"sections: up to 16"}
	}
	seen := map[string]bool{}
	for i := range d.Sections {
		s := &d.Sections[i]
		f := fmt.Sprintf("sections[%d]", i)
		if !sectionIDRe.MatchString(s.ID) || seen[s.ID] {
			return ValidationError{f + ".id: lowercase latin, unique"}
		}
		seen[s.ID] = true
		if s.Label != nil {
			if err := s.Label.check(f+".label", 40); err != nil {
				return err
			}
		}
		if s.To != nil {
			if err := checkLink(f+".to", *s.To); err != nil {
				return err
			}
		}
		if len(s.Hide) > 40 {
			return ValidationError{f + ".hide: up to 40"}
		}
		for _, h := range s.Hide {
			if err := checkLink(f+".hide", h); err != nil {
				return err
			}
		}
		if err := checkLinks(f+".add", s.Add, 20); err != nil {
			return err
		}
	}
	return nil
}

func (d *FooterDoc) check() error {
	if d.About != nil {
		if err := d.About.check("about", 400); err != nil {
			return err
		}
	}
	if len(d.Columns) > 5 {
		return ValidationError{"columns: up to 5"}
	}
	for i := range d.Columns {
		f := fmt.Sprintf("columns[%d]", i)
		if err := d.Columns[i].Title.check(f+".title", 40); err != nil {
			return err
		}
		if err := checkLinks(f+".links", d.Columns[i].Links, 12); err != nil {
			return err
		}
	}
	return nil
}

func (d *TopbarDoc) check() error { return checkLinks("links", d.Links, 6) }

// strictDecode reads one JSON object into v, refusing unknown fields.
func strictDecode(raw json.RawMessage, v any) error {
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		return ValidationError{"value: " + err.Error()}
	}
	if dec.More() {
		return ValidationError{"value: one JSON object"}
	}
	return nil
}

// docKinds are the settings documents edited through the generic
// settings routes, each with its validator.
var docKinds = map[string]func(json.RawMessage) (any, error){
	"menu": func(raw json.RawMessage) (any, error) {
		var d MenuDoc
		if err := strictDecode(raw, &d); err != nil {
			return nil, err
		}
		return d, d.check()
	},
	"footer": func(raw json.RawMessage) (any, error) {
		var d FooterDoc
		if err := strictDecode(raw, &d); err != nil {
			return nil, err
		}
		return d, d.check()
	},
	"topbar": func(raw json.RawMessage) (any, error) {
		var d TopbarDoc
		if err := strictDecode(raw, &d); err != nil {
			return nil, err
		}
		return d, d.check()
	},
}

// DocKeys lists the settings documents of the generic routes.
func DocKeys() []string {
	out := make([]string, 0, len(docKinds))
	for k := range docKinds {
		out = append(out, k)
	}
	return out
}

// Doc returns a stored settings document (empty object when none).
func (s *Service) Doc(ctx context.Context, p Principal, key string) (Setting, error) {
	if err := s.settingsOK(); err != nil {
		return Setting{}, err
	}
	if _, ok := docKinds[key]; !ok {
		return Setting{}, ErrNotFound
	}
	if err := Require(p, ActSettings); err != nil {
		return Setting{}, err
	}
	if s.docs != nil {
		d, err := s.docs.SiteDoc(ctx, key)
		if err == ErrNotFound {
			return Setting{Value: json.RawMessage(`{}`)}, nil
		}
		return Setting{Value: orEmptyObject(d.Live), UpdatedAt: d.UpdatedAt, ActorEmail: d.ActorEmail}, err
	}
	st, err := s.settings.Setting(ctx, key)
	if err == ErrNotFound {
		return Setting{Value: json.RawMessage(`{}`)}, nil
	}
	return st, err
}

// SetDoc validates and stores a settings document.
func (s *Service) SetDoc(ctx context.Context, p Principal, key string, raw json.RawMessage) (Setting, error) {
	if err := s.settingsOK(); err != nil {
		return Setting{}, err
	}
	check, ok := docKinds[key]
	if !ok {
		return Setting{}, ErrNotFound
	}
	if err := Require(p, ActSettings); err != nil {
		return Setting{}, err
	}
	v, err := check(raw)
	if err != nil {
		return Setting{}, err
	}
	if s.docs != nil {
		// The same as a draft published at once: it has its version too.
		d, err := s.docs.SiteDoc(ctx, key)
		if err != nil && err != ErrNotFound {
			return Setting{}, err
		}
		rev, err := s.docs.PutSiteDraft(ctx, key, raw, d.Rev, p.Email, s.now())
		if err != nil {
			return Setting{}, err
		}
		if _, err := s.publishSite(ctx, p, key, raw, d.Live, rev, ""); err != nil {
			return Setting{}, err
		}
		return s.Doc(ctx, p, key)
	}
	var old json.RawMessage = json.RawMessage(`{}`)
	if st, err := s.settings.Setting(ctx, key); err == nil {
		old = st.Value
	} else if err != ErrNotFound {
		return Setting{}, err
	}
	var oldV any
	_ = json.Unmarshal(old, &oldV) // stored documents are valid JSON
	if err := s.writeSetting(ctx, p, key, oldV, v); err != nil {
		return Setting{}, err
	}
	return s.settings.Setting(ctx, key)
}
