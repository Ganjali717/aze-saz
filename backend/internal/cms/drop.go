package cms

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path/filepath"
	"strings"
	"unicode/utf8"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
)

// ErrFileType: the content of a dropped file is not on the allowlist.
var ErrFileType = ValidationError{"file: this type is not allowed"}

// DraftFromFile creates the draft of a media item for a dropped file
// (mockup A02): the kind comes from its content, the title from its name.
// Rights stay unknown, so nothing of it is public until an editor decides.
func (s *Service) DraftFromFile(ctx context.Context, p Principal, name string, typ media.Type) (ItemDoc, error) {
	kind, ok := map[media.Type]domain.MediaKind{
		media.TypeAudio: domain.MediaAudio, media.TypeVideo: domain.MediaVideo,
		media.TypeImage: domain.MediaImage, media.TypePDF: domain.MediaDocument,
	}[typ]
	if !ok {
		return ItemDoc{}, ErrFileType
	}
	title := strings.TrimSuffix(filepath.Base(name), filepath.Ext(name))
	title = strings.Join(strings.Fields(strings.NewReplacer("_", " ", "<", " ", ">", " ").Replace(title)), " ")
	if title == "" || title == "." {
		title = "Adsız fayl"
	}
	for utf8.RuneCountInString(title) > 200 {
		_, n := utf8.DecodeLastRuneInString(title)
		title = title[:len(title)-n]
	}
	return s.newDraft(ctx, p, domain.KindMedia, title, func(f map[string]any) { f["kind"] = kind })
}

// newDraft saves an empty item with a title, under the first free address.
func (s *Service) newDraft(ctx context.Context, p Principal, kind domain.Kind, title string, set func(map[string]any)) (ItemDoc, error) {
	base := search.Slug(title)
	if len(base) > 80 {
		base = strings.Trim(base[:80], "-")
	}
	if base == "" {
		base = "fayl"
	}
	for i := 1; ; i++ {
		slug := base
		if i > 1 {
			slug = fmt.Sprintf("%s-%d", base, i)
		}
		f := emptyFields(kind)
		f["slug"], f[titleField(kind)] = slug, title
		set(f)
		raw, err := json.Marshal(f)
		if err != nil {
			return ItemDoc{}, err
		}
		doc, err := s.Save(ctx, p, ItemDoc{Kind: kind, Fields: raw,
			Editorial: EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsUnknown, SourceIDs: []string{}}}, true)
		if errors.Is(err, ErrConflict) && i < 50 {
			continue // another file with this name
		}
		return doc, err
	}
}
