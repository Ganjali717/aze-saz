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

// ImageKinds have a main picture: the portrait of an ashiq, the cover of a
// book, the photo of a village.
var ImageKinds = []domain.Kind{
	domain.KindAshiq, domain.KindHava, domain.KindPublication, domain.KindPlace, domain.KindNews,
	domain.KindLesson, domain.KindArchive, domain.KindPage, domain.KindInstrument,
}

// HasImage reports whether items of the kind have a main picture.
func HasImage(k domain.Kind) bool { return slices.Contains(ImageKinds, k) }

const (
	maxAlt     = 300
	maxCaption = 500
)

// applyImage checks fields["image"]; null and an empty media id mean none.
func (s *Service) applyImage(ctx context.Context, kind domain.Kind, fields map[string]any) error {
	raw, sent := fields["image"]
	delete(fields, "image")
	if !sent || raw == nil {
		return nil
	}
	if !HasImage(kind) {
		return ValidationError{"unknown fields: image"}
	}
	b, err := json.Marshal(raw)
	if err != nil {
		return err
	}
	dec := json.NewDecoder(strings.NewReader(string(b)))
	dec.DisallowUnknownFields()
	var x domain.ItemImage
	if err := dec.Decode(&x); err != nil {
		return ValidationError{"fields do not match the item type"}
	}
	if x.MediaID == "" {
		return nil
	}
	x.Alt, x.Caption = strings.TrimSpace(x.Alt), strings.TrimSpace(x.Caption)
	if utf8.RuneCountInString(x.Alt) > maxAlt {
		return ValidationError{fmt.Sprintf("alt: up to %d characters", maxAlt)}
	}
	if utf8.RuneCountInString(x.Caption) > maxCaption {
		return ValidationError{fmt.Sprintf("caption: up to %d characters", maxCaption)}
	}
	in := func(v float64) bool { return v >= 0 && v <= 100 }
	if p := x.Focus; p != nil && (!in(p.X) || !in(p.Y)) {
		return ValidationError{"fields do not match the item type"}
	}
	if c := x.Crop; c != nil && (!in(c.X) || !in(c.Y) || c.W < 5 || c.H < 5 || c.X+c.W > 100.01 || c.Y+c.H > 100.01) {
		return ValidationError{"fields do not match the item type"}
	}
	m, err := s.content.Get(ctx, domain.KindMedia, x.MediaID)
	if err != nil {
		return ValidationError{fmt.Sprintf("no media with id %s", x.MediaID)}
	}
	var mf struct {
		Kind domain.MediaKind `json:"kind"`
	}
	if json.Unmarshal(m.Fields, &mf) != nil || mf.Kind != domain.MediaImage {
		return ValidationError{"image: only a picture"}
	}
	fields["image"] = x
	return nil
}
