package cms

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// RichFields are the long texts of a kind that may have formatting.
var RichFields = map[domain.Kind][]string{
	domain.KindAshiq:       {"bio"},
	domain.KindHava:        {"description"},
	domain.KindPublication: {"abstract"},
	domain.KindNews:        {"body"},
	domain.KindArchive:     {"description"},
	domain.KindPage:        {"body"},
	domain.KindInstrument:  {"description"},
}

const (
	maxRichNodes   = 5000
	maxRichDepth   = 12
	maxRichCaption = 500
)

// richNode is a node of a ProseMirror document. Only what is listed in
// richBlocks, richInline and richMarks is ever stored: an unknown node, mark
// or attribute refuses the save, so the site draws nothing it does not know.
// There is no HTML anywhere on the way.
type richNode struct {
	Type    string         `json:"type"`
	Attrs   map[string]any `json:"attrs,omitempty"`
	Content []richNode     `json:"content,omitempty"`
	Marks   []richMark     `json:"marks,omitempty"`
	Text    string         `json:"text,omitempty"`
}

type richMark struct {
	Type  string         `json:"type"`
	Attrs map[string]any `json:"attrs,omitempty"`
}

// What each block may contain.
var richBlocks = map[string][]string{
	"doc":         {"paragraph", "heading", "bulletList", "orderedList", "blockquote", "stanza", "media"},
	"bulletList":  {"listItem"},
	"orderedList": {"listItem"},
	"listItem":    {"paragraph", "bulletList", "orderedList"},
	"blockquote":  {"paragraph"},
	"paragraph":   richInline,
	"heading":     richInline,
	"stanza":      {"text", "hardBreak"},
}

var (
	richInline = []string{"text", "hardBreak", "footnote"}
	mediaSizes = []string{"normal", "wide", "left", "right"}
)

type richCheck struct {
	nodes, notes int
	refs         []domain.Ref
	plain        strings.Builder
	formatted    bool // more than plain paragraphs
}

var errRich = ValidationError{"rich: this text has a block or a style that is not allowed"}

// normRich checks the document of one field and returns it as stored, nil
// when it has no formatting, with the plain text and the items it names.
func normRich(raw any) (doc json.RawMessage, plain string, refs []domain.Ref, err error) {
	b, err := json.Marshal(raw)
	if err != nil {
		return nil, "", nil, errRich
	}
	var root richNode
	dec := json.NewDecoder(strings.NewReader(string(b)))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&root); err != nil || root.Type != "doc" {
		return nil, "", nil, errRich
	}
	c := &richCheck{}
	if err := c.node(&root, 0); err != nil {
		return nil, "", nil, err
	}
	plain = strings.TrimSpace(c.plain.String())
	if !c.formatted {
		return nil, plain, nil, nil
	}
	out, err := json.Marshal(root)
	return out, plain, c.refs, err
}

func (c *richCheck) node(n *richNode, depth int) error {
	c.nodes++
	if c.nodes > maxRichNodes || depth > maxRichDepth {
		return ValidationError{"rich: this text is too long or too deeply nested"}
	}
	if n.Type != "text" && (n.Text != "" || len(n.Marks) > 0) {
		return errRich
	}
	switch n.Type {
	case "text":
		return c.text(n)
	case "hardBreak":
		c.plain.WriteString("\n")
		return leaf(n, nil)
	case "footnote":
		return c.footnote(n)
	case "media":
		return c.media(n)
	}
	allowed, ok := richBlocks[n.Type]
	if !ok {
		return errRich
	}
	switch n.Type {
	case "heading":
		if l, _ := n.Attrs["level"].(float64); l != 2 && l != 3 {
			return errRich
		}
		n.Attrs = map[string]any{"level": n.Attrs["level"]}
	case "orderedList":
		start, _ := n.Attrs["start"].(float64)
		n.Attrs = nil
		if start > 1 && start < 10000 {
			n.Attrs = map[string]any{"start": int(start)}
		}
	default:
		n.Attrs = nil
	}
	if n.Type != "doc" && n.Type != "paragraph" {
		c.formatted = true
	}
	for i := range n.Content {
		if !slices.Contains(allowed, n.Content[i].Type) {
			return errRich
		}
		if err := c.node(&n.Content[i], depth+1); err != nil {
			return err
		}
	}
	if allowed[0] == "text" {
		c.plain.WriteString("\n\n")
	}
	return nil
}

func (c *richCheck) text(n *richNode) error {
	if n.Text == "" || len(n.Attrs) > 0 || len(n.Content) > 0 {
		return errRich
	}
	seen := map[string]bool{}
	for i := range n.Marks {
		m := &n.Marks[i]
		if seen[m.Type] {
			return errRich
		}
		seen[m.Type] = true
		switch m.Type {
		case "bold", "italic":
			m.Attrs = nil
		case "link":
			href, _ := m.Attrs["href"].(string)
			if strings.TrimSpace(href) == "" || len(href) > 2000 || !safeLink(href) {
				return ValidationError{"rich.href: an http(s):// address or a site path starting with /"}
			}
			m.Attrs = map[string]any{"href": strings.TrimSpace(href)}
		default:
			return errRich
		}
		c.formatted = true
	}
	c.plain.WriteString(n.Text)
	return nil
}

func leaf(n *richNode, attrs map[string]any) error {
	if len(n.Content) > 0 {
		return errRich
	}
	n.Attrs = attrs
	return nil
}

// footnote names a source of the portal, has its own words, or both.
func (c *richCheck) footnote(n *richNode) error {
	id, _ := n.Attrs["sourceId"].(string)
	text, _ := n.Attrs["text"].(string)
	text = strings.TrimSpace(text)
	if (id == "" && text == "") || utf8.RuneCountInString(text) > maxRichCaption {
		return ValidationError{fmt.Sprintf("rich.footnote: 1–%d characters or a source", maxRichCaption)}
	}
	c.notes++
	c.formatted = true
	attrs := map[string]any{}
	if id != "" {
		attrs["sourceId"] = id
		c.refs = append(c.refs, domain.Ref{Kind: domain.KindSource, ID: id})
	}
	if text != "" {
		attrs["text"] = text
	}
	return leaf(n, attrs)
}

// media shows an item of the media library: a picture, a recording, a video
// or a YouTube video. Its files, author and rights come from the item.
func (c *richCheck) media(n *richNode) error {
	id, _ := n.Attrs["id"].(string)
	size, _ := n.Attrs["size"].(string)
	caption, _ := n.Attrs["caption"].(string)
	caption = strings.TrimSpace(caption)
	if size == "" {
		size = "normal"
	}
	if id == "" || !slices.Contains(mediaSizes, size) {
		return errRich
	}
	if utf8.RuneCountInString(caption) > maxRichCaption {
		return ValidationError{fmt.Sprintf("rich.caption: up to %d characters", maxRichCaption)}
	}
	c.formatted = true
	c.refs = append(c.refs, domain.Ref{Kind: domain.KindMedia, ID: id})
	attrs := map[string]any{"id": id, "size": size}
	if caption != "" {
		attrs["caption"] = caption
	}
	return leaf(n, attrs)
}

// applyRich checks fields["rich"] and writes the plain text of each document
// into its field. A field whose document has no formatting keeps only the
// plain text.
func (s *Service) applyRich(ctx context.Context, kind domain.Kind, fields map[string]any) error {
	in, sent := fields["rich"].(map[string]any)
	delete(fields, "rich")
	if !sent {
		return nil
	}
	out := map[string]any{}
	var refs []domain.Ref
	for f, raw := range in {
		if raw == nil {
			continue
		}
		if !slices.Contains(RichFields[kind], f) {
			return errRich
		}
		doc, plain, r, err := normRich(raw)
		if err != nil {
			return err
		}
		fields[f] = nil
		if plain != "" {
			fields[f] = plain
		}
		if doc != nil {
			out[f] = doc
			refs = append(refs, r...)
		}
	}
	if len(refs) > 0 {
		exists, err := s.content.Exists(ctx, refs)
		if err != nil {
			return err
		}
		for _, r := range refs {
			if !exists[r] {
				return ValidationError{fmt.Sprintf("no %s with id %s", r.Kind, r.ID)}
			}
		}
	}
	if len(out) > 0 {
		fields["rich"] = out
	}
	return nil
}

// dropRich forgets the formatting of a field that got a new plain text from
// elsewhere (CSV).
func dropRich(fields map[string]any, field string) {
	if m, ok := fields["rich"].(map[string]any); ok {
		delete(m, field)
	}
}
