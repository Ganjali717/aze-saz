package service

import (
	"context"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

type enveloped interface{ Envelope() *domain.Editorial }

// withPictures puts the items into the language of the request and fills the
// picture of every one that has it. A picture that
// is not published, or not for this visitor, is left out: the page shows its
// medallion or cover instead.
func withPictures[T any](ctx context.Context, c *Catalog, items []T) error {
	if err := localise(ctx, c, items); err != nil {
		return err
	}
	if pubs, ok := any(items).([]domain.Publication); ok {
		if err := c.readable(ctx, pubs); err != nil {
			return err
		}
	}
	want := map[string][]*domain.Editorial{}
	var ids []string
	for i := range items {
		x, ok := any(&items[i]).(enveloped)
		if !ok {
			return nil
		}
		e := x.Envelope()
		if e.Image == nil {
			continue
		}
		if want[e.Image.MediaID] == nil {
			ids = append(ids, e.Image.MediaID)
		}
		want[e.Image.MediaID] = append(want[e.Image.MediaID], e)
	}
	if len(ids) == 0 || c.files == nil {
		return nil
	}
	media, err := c.s.Media().ByIDs(ctx, ids, pub)
	if err != nil {
		return err
	}
	files, err := c.files(ctx, media)
	if err != nil {
		return err
	}
	for _, m := range media {
		f := files[m.ID]
		if f == nil || len(f.Images) == 0 {
			continue
		}
		for _, e := range want[m.ID] {
			alt := e.Image.Alt
			if alt == "" {
				alt = m.Title
			}
			e.Picture = &domain.Picture{Srcs: f.Images, Alt: alt, Caption: e.Image.Caption, Focus: e.Image.Focus, Crop: e.Image.Crop,
				Author: m.Author, License: m.License, LicenseURL: m.LicenseURL, SourceURL: m.SourceURL}
		}
	}
	return nil
}

// withPicture is withPictures for one item.
func withPicture[T any](ctx context.Context, c *Catalog, item *T) error {
	one := []T{*item}
	if err := withPictures(ctx, c, one); err != nil {
		return err
	}
	*item = one[0]
	return nil
}
