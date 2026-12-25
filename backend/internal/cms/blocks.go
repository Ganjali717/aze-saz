package cms

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// PageDoc is a public page made of blocks. Blocks are typed records checked
// here: no HTML, JS or CSS can come in through them.
type PageDoc struct {
	// Title and Description of a page of the owner's own (page:s/…); on a
	// built-in page they are nil and the page keeps its own.
	Title       *L10n   `json:"title,omitempty"`
	Description *L10n   `json:"description,omitempty"`
	Blocks      []Block `json:"blocks"`
}

// Block is one part of a page. Which fields a type uses is in blockTypes;
// the rest must be absent.
type Block struct {
	ID     string `json:"id"`
	Type   string `json:"type"`
	Hidden bool   `json:"hidden,omitempty"`
	// Tinted gives the block the darker background.
	Tinted  bool  `json:"tinted,omitempty"`
	Eyebrow *L10n `json:"eyebrow,omitempty"`
	Heading *L10n `json:"heading,omitempty"`
	Text    *L10n `json:"text,omitempty"`
	Author  *L10n `json:"author,omitempty"`
	// Rich is the formatted text by language, az first.
	Rich    map[string]json.RawMessage `json:"rich,omitempty"`
	Media   []string                   `json:"media,omitempty"`
	Kind    domain.Kind                `json:"kind,omitempty"`
	Items   []string                   `json:"items,omitempty"`
	Limit   int                        `json:"limit,omitempty"`
	Sort    string                     `json:"sort,omitempty"` // new | title
	Buttons []NavLinkDoc               `json:"buttons,omitempty"`
	Level   string                     `json:"level,omitempty"` // banner: info | warning
	Lines   []VerseLine                `json:"lines,omitempty"`
}

// VerseLine is a line of the day with the poem it is from.
type VerseLine struct {
	Text   string `json:"text"`
	PoemID string `json:"poemId"`
}

// blockTypes lists the fields each type takes and those it needs.
var blockTypes = map[string]struct{ takes, needs []string }{
	// The page's own content: a list with its filters, a form. It can be
	// moved and hidden, not made twice.
	"main": {},
	// Parts of the home page as designed.
	// Its words may be changed; items is the tune of «İndi səslənir».
	"home-hero":   {[]string{"heading", "text", "buttons", "items"}, nil},
	"home-search": {}, "home-quick": {}, "home-week": {}, "home-ashiq": {}, "home-verse": {},
	"home-tunes": {[]string{"eyebrow", "heading"}, nil},
	"saz":        {}, "submit": {},
	"lineage":  {[]string{"eyebrow", "heading", "items"}, nil}, // items: the ashiq in the middle
	"map":      {[]string{"eyebrow", "heading", "text"}, nil},
	"hero":     {[]string{"eyebrow", "heading", "text", "media", "buttons"}, []string{"heading"}},
	"text":     {[]string{"heading", "rich"}, []string{"rich"}},
	"gallery":  {[]string{"heading", "media"}, []string{"media"}},
	"video":    {[]string{"heading", "text", "media"}, []string{"media"}},
	"quote":    {[]string{"text", "author", "buttons"}, []string{"text"}},
	"featured": {[]string{"eyebrow", "heading", "kind", "items", "buttons"}, []string{"kind", "items"}},
	"list":     {[]string{"eyebrow", "heading", "kind", "limit", "sort", "buttons"}, []string{"kind", "limit"}},
	"news":     {[]string{"eyebrow", "heading", "limit", "buttons"}, []string{"limit"}},
	"cta":      {[]string{"heading", "text", "buttons"}, []string{"heading", "buttons"}},
	"line":     {[]string{"heading", "lines"}, []string{"lines"}},
	"banner":   {[]string{"text", "buttons", "level"}, []string{"text"}},
}

// once are the types a page has at most one of.
var once = []string{"main", "home-hero", "home-search", "home-quick", "home-week", "home-ashiq", "home-verse", "home-tunes", "saz", "lineage", "map", "submit"}

// ListKinds can be shown in a list or as chosen items.
var ListKinds = []domain.Kind{
	domain.KindAshiq, domain.KindHava, domain.KindPoem, domain.KindPublication, domain.KindMedia,
	domain.KindArchive, domain.KindLesson, domain.KindNews, domain.KindInstrument, domain.KindPlace,
}

func (b *Block) has() map[string]bool {
	return map[string]bool{
		"eyebrow": b.Eyebrow != nil, "heading": b.Heading != nil, "text": b.Text != nil, "author": b.Author != nil, "rich": len(b.Rich) > 0,
		"media": len(b.Media) > 0, "kind": b.Kind != "", "items": len(b.Items) > 0, "limit": b.Limit != 0, "sort": b.Sort != "",
		"buttons": len(b.Buttons) > 0, "level": b.Level != "", "lines": len(b.Lines) > 0,
	}
}

const maxBlocks = 60

// checkPage validates a page and normalises its texts. A draft may have
// blocks that are not filled in yet, and so may a hidden block.
func (s *Service) checkPage(ctx context.Context, key string, d *PageDoc, final bool) error {
	own := strings.HasPrefix(key, "page:s/")
	if own != (d.Title != nil) {
		return ValidationError{"title is required"}
	}
	if d.Title != nil {
		if err := d.Title.check("title", 120); err != nil {
			return err
		}
	}
	if d.Description != nil {
		if err := d.Description.check("description", 300); err != nil {
			return err
		}
	}
	if len(d.Blocks) > maxBlocks {
		return ValidationError{fmt.Sprintf("blocks: up to %d", maxBlocks)}
	}
	if d.Blocks == nil {
		d.Blocks = []Block{}
	}
	ids, types := map[string]bool{}, map[string]int{}
	var refs []domain.Ref
	for i := range d.Blocks {
		b := &d.Blocks[i]
		if !sectionIDRe.MatchString(b.ID) || ids[b.ID] {
			return ValidationError{fmt.Sprintf("blocks[%d].id: lowercase latin, unique", i)}
		}
		ids[b.ID] = true
		types[b.Type]++
		r, err := s.checkBlock(ctx, fmt.Sprintf("blocks[%d]", i), b, final)
		if err != nil {
			return err
		}
		refs = append(refs, r...)
	}
	for _, t := range once {
		if types[t] > 1 {
			return ValidationError{"blocks: this block can be there once"}
		}
	}
	if !own && key != "page:home" && types["main"] != 1 {
		return ValidationError{"blocks: the page needs its main part"}
	}
	if own && types["main"] > 0 {
		return ValidationError{"invalid query"}
	}
	if len(refs) == 0 {
		return nil
	}
	exists, err := s.content.Exists(ctx, refs)
	if err != nil {
		return err
	}
	for _, r := range refs {
		if !exists[r] {
			return ValidationError{fmt.Sprintf("no %s with id %s", r.Kind, r.ID)}
		}
	}
	return nil
}

func (s *Service) checkBlock(ctx context.Context, f string, b *Block, final bool) ([]domain.Ref, error) {
	t, ok := blockTypes[b.Type]
	if !ok {
		return nil, ValidationError{"unknown block"}
	}
	has := b.has()
	for name, set := range has {
		if set && !slices.Contains(t.takes, name) {
			return nil, ValidationError{"unknown fields: " + name}
		}
	}
	for _, name := range t.needs {
		if final && !b.Hidden && !has[name] {
			return nil, ValidationError{fmt.Sprintf("%s.%s is required", f, name)}
		}
	}
	for _, x := range []struct {
		name string
		text *L10n
		max  int
	}{{"eyebrow", b.Eyebrow, 60}, {"heading", b.Heading, 160}, {"text", b.Text, 1000}, {"author", b.Author, 160}} {
		if x.text != nil {
			if err := x.text.check(f+"."+x.name, x.max); err != nil {
				return nil, err
			}
		}
	}
	if err := checkLinks(f+".buttons", b.Buttons, 3); err != nil {
		return nil, err
	}
	var refs []domain.Ref
	add := func(kind domain.Kind, ids []string, max int, name string) error {
		if len(ids) > max {
			return ValidationError{fmt.Sprintf("%s.%s: up to %d", f, name, max)}
		}
		for _, id := range ids {
			refs = append(refs, domain.Ref{Kind: kind, ID: id})
		}
		return nil
	}
	most := 40
	if b.Type == "hero" || b.Type == "video" {
		most = 1
	}
	if err := add(domain.KindMedia, b.Media, most, "media"); err != nil {
		return nil, err
	}
	if b.Kind != "" && !slices.Contains(ListKinds, b.Kind) {
		return nil, ValidationError{"unknown kind"}
	}
	kind, many := b.Kind, 24
	if b.Type == "home-hero" {
		kind, many = domain.KindHava, 1
	}
	if b.Type == "lineage" {
		kind, many = domain.KindAshiq, 1
	}
	if err := add(kind, b.Items, many, "items"); err != nil {
		return nil, err
	}
	if b.Limit < 0 || b.Limit > 24 {
		return nil, ValidationError{f + ".limit: up to 24"}
	}
	if !slices.Contains([]string{"", "new", "title"}, b.Sort) || !slices.Contains([]string{"", "info", "warning"}, b.Level) {
		return nil, ValidationError{"invalid query"}
	}
	if len(b.Lines) > 100 {
		return nil, ValidationError{f + ".lines: up to 100"}
	}
	for i := range b.Lines {
		l := &b.Lines[i]
		l.Text = strings.TrimSpace(l.Text)
		if l.Text == "" || !plain(l.Text, 300) {
			return nil, ValidationError{f + ".text: 1–300 characters, no < >"}
		}
		refs = append(refs, domain.Ref{Kind: domain.KindPoem, ID: l.PoemID})
	}
	for lang, raw := range b.Rich {
		if lang != "az" && !slices.Contains(Languages, lang) {
			return nil, ValidationError{"invalid query"}
		}
		var v any
		if err := json.Unmarshal(raw, &v); err != nil {
			return nil, errRich
		}
		doc, text, r, err := normRich(v)
		if err != nil {
			return nil, err
		}
		var keep any = doc
		if doc == nil {
			if text == "" {
				delete(b.Rich, lang)
				continue
			}
			// Paragraphs without formatting: an item keeps them in its
			// plain field, a block has none.
			keep = v
		}
		clean, err := json.Marshal(keep)
		if err != nil {
			return nil, err
		}
		b.Rich[lang] = clean
		refs = append(refs, r...)
	}
	if final && !b.Hidden && b.Type == "text" && b.Rich["az"] == nil {
		return nil, ValidationError{f + ".rich is required"}
	}
	return refs, nil
}
