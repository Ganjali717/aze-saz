package service

import (
	"context"
	"encoding/json"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// RichView is the formatted long text of a detail page with the media and
// the sources it names. Unpublished ones are left out, and restricted media
// comes without files, as everywhere.
type RichView struct {
	Rich        domain.RichDocs `json:"rich,omitempty"`
	RichMedia   []MediaCard     `json:"richMedia,omitempty"`
	RichSources []domain.Source `json:"richSources,omitempty"`
}

func (c *Catalog) richView(ctx context.Context, docs domain.RichDocs) (RichView, error) {
	v := RichView{Rich: docs}
	var media, sources []string
	seen := map[string]bool{}
	add := func(list *[]string, id string) {
		if id != "" && !seen[id] {
			seen[id] = true
			*list = append(*list, id)
		}
	}
	type node struct {
		Type  string `json:"type"`
		Attrs struct {
			ID       string `json:"id"`
			SourceID string `json:"sourceId"`
		} `json:"attrs"`
		Content []json.RawMessage `json:"content"`
	}
	var walk func(raw json.RawMessage)
	walk = func(raw json.RawMessage) {
		var n node
		if json.Unmarshal(raw, &n) != nil {
			return
		}
		switch n.Type {
		case "media":
			add(&media, n.Attrs.ID)
		case "footnote":
			add(&sources, n.Attrs.SourceID)
		}
		for _, x := range n.Content {
			walk(x)
		}
	}
	for _, d := range docs {
		walk(d)
	}
	if len(media) > 0 {
		items, err := c.s.Media().ByIDs(ctx, media, pub)
		if err != nil {
			return v, err
		}
		if v.RichMedia, err = c.mediaCards(ctx, items); err != nil {
			return v, err
		}
	}
	if len(sources) > 0 {
		var err error
		if v.RichSources, err = c.s.Sources().ByIDs(ctx, sources, pub); err != nil {
			return v, err
		}
	}
	return v, nil
}

// RichParts is richView for the documents of a page block.
func (c *Catalog) RichParts(ctx context.Context, docs domain.RichDocs) (RichView, error) {
	return c.richView(ctx, docs)
}

// MediaCards returns published media in the order of ids.
func (c *Catalog) MediaCards(ctx context.Context, ids []string) ([]MediaCard, error) {
	items, err := c.s.Media().ByIDs(ctx, ids, pub)
	if err != nil {
		return nil, mapErr(err)
	}
	if err := withPictures(ctx, c, items); err != nil {
		return nil, err
	}
	return c.mediaCards(ctx, items)
}
