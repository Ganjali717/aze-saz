package media

import (
	"context"
	"strings"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/mediaurl"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
)

// URLs turns stored files into the URLs a visitor may use (SECURITY.md §4):
// open → the public base (CDN; dev: the SeaweedFS public bucket), portal_only →
// a goyce-media-v1 signed path under the signed base (Worker; dev: the API),
// everything else → nothing. Originals are never listed.
type URLs struct {
	PublicBase string // MEDIA_PUBLIC_BASE, e.g. https://cdn.goycheashig.az
	SignedBase string // MEDIA_SIGNED_BASE, e.g. https://media.goycheashig.az
	Secret     []byte // MEDIA_HMAC_SECRET
	Buckets    storage.Names
	Now        func() time.Time
	Files      func(ctx context.Context, ids []string) (map[string][]domain.MediaFile, error)
}

// signedExp is 10–15 minutes ahead, rounded to 5 minutes so the URL (and
// the cached API response around it) stays the same for a while.
func (u URLs) signedExp() int64 {
	t := u.Now().Add(10 * time.Minute).Unix()
	return (t/300 + 1) * 300
}

func (u URLs) url(rights domain.Rights, key string, depth int) string {
	switch rights {
	case domain.RightsOpen:
		return strings.TrimRight(u.PublicBase, "/") + "/" + key
	case domain.RightsPortalOnly:
		if len(u.Secret) == 0 {
			return ""
		}
		p, err := mediaurl.Sign(u.Secret, key, depth, u.signedExp(), string(domain.RightsPortalOnly))
		if err != nil {
			return ""
		}
		return strings.TrimRight(u.SignedBase, "/") + p
	}
	return ""
}

// For builds the files of each item it may show.
func (u URLs) For(ctx context.Context, items []domain.MediaAsset) (map[string]*domain.MediaFiles, error) {
	var ids []string
	rights, video := map[string]domain.Rights{}, map[string]string{}
	for _, m := range items {
		if m.Rights == domain.RightsOpen || m.Rights == domain.RightsPortalOnly {
			ids = append(ids, m.ID)
			rights[m.ID] = m.Rights
			if m.YouTube != nil {
				video[m.ID] = m.YouTube.ID
			}
		}
	}
	out := map[string]*domain.MediaFiles{}
	if len(ids) == 0 {
		return out, nil
	}
	stored, err := u.Files(ctx, ids)
	if err != nil {
		return nil, err
	}
	for id, files := range stored {
		r := rights[id]
		mf := &domain.MediaFiles{}
		for _, f := range files {
			if f.Bucket != WebBucket(u.Buckets, r) { // never an original, never a stale bucket
				continue
			}
			switch f.Role {
			case "audio":
				if url := u.url(r, f.Key, 0); url != "" {
					mf.Audio = &domain.AudioFile{URL: url, Mime: f.Mime, DurationSec: f.DurationSec, Peaks: f.Peaks}
				}
			case "hls":
				// The token covers the whole rendition directory: m/<hash>/hls/.
				if url := u.url(r, f.Key, 3); url != "" {
					if mf.Video == nil {
						mf.Video = &domain.VideoFile{}
					}
					mf.Video.HLS, mf.Video.Width, mf.Video.Height, mf.Video.DurationSec = url, f.Width, f.Height, f.DurationSec
				}
			case "poster":
				if IsYouTubePoster(f) {
					// Of the current video only; the cover of a former one
					// waits for its replacement.
					if f.Variant == video[id] {
						mf.YouTubePoster = u.url(r, f.Key, 0)
					}
					continue
				}
				if url := u.url(r, f.Key, 0); url != "" {
					if mf.Video == nil {
						mf.Video = &domain.VideoFile{}
					}
					mf.Video.Poster = url
				}
			case "image":
				if url := u.url(r, f.Key, 0); url != "" {
					mf.Images = append(mf.Images, domain.ImageSrc{URL: url, Mime: f.Mime, Width: f.Width})
				}
			}
		}
		if mf.Video != nil && mf.Video.HLS == "" {
			mf.Video = nil
		}
		if mf.Audio != nil || mf.Video != nil || len(mf.Images) > 0 || mf.YouTubePoster != "" {
			out[id] = mf
		}
	}
	return out, nil
}
