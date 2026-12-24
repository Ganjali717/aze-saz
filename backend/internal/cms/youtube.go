package cms

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"sync"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
)

// ytState is the last daily check (CheckYouTube) for the dashboard.
type ytState struct {
	ytMu     sync.Mutex
	ytBroken []YouTubeBroken
}

// YouTubeLookup reads a video's title and channel (oEmbed). nil: metadata
// is not fetched (tests, no network).
type YouTubeLookup interface {
	Lookup(ctx context.Context, id string) (media.YouTubeMeta, error)
}

// SetYouTube enables oEmbed metadata for YouTube media.
func (s *Service) SetYouTube(l YouTubeLookup) { s.youtube = l }

// SetPosterQueue sets how the cover of a YouTube video is queued for the
// media worker, which mirrors it into the public bucket (EM 23.12).
func (s *Service) SetPosterQueue(f func(ctx context.Context, mediaID, videoID string) error) {
	s.posterQueue = f
}

// SetRightsQueue sets how the files of a media item are brought in line with
// its rights.
func (s *Service) SetRightsQueue(f func(ctx context.Context, mediaID string) error) {
	s.rightsQueue = f
}

// queueRights: after a change of rights the copies for visitors are made or
// deleted by the worker. The save stands even if that fails: the worker
// looks for such items by itself as well.
func (s *Service) queueRights(ctx context.Context, old, doc ItemDoc) {
	if s.rightsQueue == nil || doc.Kind != domain.KindMedia || doc.Editorial.Rights == old.Editorial.Rights {
		return
	}
	if err := s.rightsQueue(ctx, doc.ID); err != nil {
		s.logger.WarnContext(ctx, "files not queued after a change of rights", "media", doc.ID, "err", err)
	}
}

// queuePoster queues the cover when an item got a video or another one. The
// save stands even if that fails: «api media research» queues what is
// missing.
func (s *Service) queuePoster(ctx context.Context, old, doc ItemDoc) {
	if s.posterQueue == nil || doc.Kind != domain.KindMedia {
		return
	}
	id := youtubeID(doc.Fields)
	if id == "" || id == youtubeID(old.Fields) {
		return
	}
	if err := s.posterQueue(ctx, doc.ID, id); err != nil {
		s.logger.WarnContext(ctx, "youtube cover not queued", "media", doc.ID, "err", err)
	}
}

func youtubeID(fields json.RawMessage) string {
	var f struct {
		YouTube *struct {
			ID string `json:"id"`
		} `json:"youtube"`
	}
	if json.Unmarshal(fields, &f) != nil || f.YouTube == nil {
		return ""
	}
	return f.YouTube.ID
}

// normYouTube turns fields["youtube"] of a media item into the stored form
// {"id", "start", "title", "channel"} (EM 2026-12-22):
//   - the editor sends a link ("…") or {"url": "…"} / {"id": "…", "start": n};
//     only the ID and the start second are kept, never the link;
//   - only open (public) items: portal_only, restricted, biblio_only… may
//     not point at YouTube;
//   - audio or video only, with author and licence like an uploaded file;
//     sourceUrl becomes the canonical watch link.
func (s *Service) normYouTube(ctx context.Context, fields map[string]any, rights domain.Rights) error {
	raw, ok := fields["youtube"]
	if !ok || raw == nil {
		return nil
	}
	var id string
	var start int
	var keep map[string]any
	switch v := raw.(type) {
	case string:
		if strings.TrimSpace(v) == "" {
			fields["youtube"] = nil
			return nil
		}
		var err error
		if id, start, err = media.ParseYouTube(v); err != nil {
			return ValidationError{"youtube: " + err.Error()}
		}
	case map[string]any:
		keep = v
		if u, _ := v["url"].(string); u != "" {
			var err error
			if id, start, err = media.ParseYouTube(u); err != nil {
				return ValidationError{"youtube: " + err.Error()}
			}
		} else {
			id, _ = v["id"].(string)
			if !media.ValidYouTubeID(id) {
				return ValidationError{"youtube: id must be the 11-character video ID"}
			}
			start = intOf(v["start"])
		}
	default:
		return ValidationError{"youtube: a link or {id, start}"}
	}
	if rights != domain.RightsOpen {
		return ValidationError{"youtube: only open (public) material can come from YouTube"}
	}
	if k, _ := fields["kind"].(string); k != string(domain.MediaAudio) && k != string(domain.MediaVideo) {
		return ValidationError{"youtube: only audio or video"}
	}
	for _, f := range []string{"author", "license"} {
		if v, _ := fields[f].(string); strings.TrimSpace(v) == "" {
			return ValidationError{"youtube: " + f + " is required"}
		}
	}
	out := map[string]any{"id": id}
	if start > 0 {
		out["start"] = start
	}
	// Keep known metadata when the video did not change.
	if keep != nil && keep["id"] == id {
		for _, k := range []string{"title", "channel", "unavailable", "checkedAt"} {
			if v, ok := keep[k]; ok {
				out[k] = v
			}
		}
	}
	if s.youtube != nil {
		m, err := s.youtube.Lookup(ctx, id)
		switch {
		case errors.Is(err, media.ErrYouTubeUnavailable):
			return ValidationError{"youtube: the video is not available (removed, private or not embeddable)"}
		case err == nil:
			out["title"], out["channel"] = m.Title, m.Channel
			delete(out, "unavailable")
		default:
			// Timeout or YouTube down: save; the daily check fills it later.
			s.logger.Warn("youtube oembed", "err", err)
		}
	}
	fields["youtube"] = out
	fields["sourceUrl"] = "https://www.youtube.com/watch?v=" + id
	return nil
}

func intOf(v any) int {
	switch n := v.(type) {
	case float64:
		return int(n)
	case int:
		return n
	case interface{ Int64() (int64, error) }:
		i, _ := n.Int64()
		return int(i)
	}
	return 0
}

// YouTubeBroken is a media item whose YouTube video is gone.
type YouTubeBroken struct {
	Kind  domain.Kind `json:"kind"`
	ID    string      `json:"id"`
	Title string      `json:"title"`
	Video string      `json:"video"`
}

// CheckYouTube asks oEmbed about every media item that plays from YouTube
// (daily, from serve): 401/403/404 marks it unavailable («Video əlçatan
// deyil» on the dashboard), a later success clears the mark. Network errors
// change nothing. Returns the unavailable items.
func (s *Service) CheckYouTube(ctx context.Context) ([]YouTubeBroken, error) {
	if s.youtube == nil || s.content == nil {
		return nil, nil
	}
	broken := []YouTubeBroken{}
	var after *ListCursor
	for {
		page, err := s.content.List(ctx, ListParams{Kind: domain.KindMedia, Kinds: []domain.Kind{domain.KindMedia}, ByTitle: true, After: after, Limit: 200})
		if err != nil {
			return nil, err
		}
		for _, it := range page.Items {
			doc, err := s.content.Get(ctx, it.Kind, it.ID)
			if err != nil {
				continue
			}
			var fields map[string]any
			if json.Unmarshal(doc.Fields, &fields) != nil {
				continue
			}
			yt, _ := fields["youtube"].(map[string]any)
			id, _ := yt["id"].(string)
			if !media.ValidYouTubeID(id) {
				continue
			}
			m, err := s.youtube.Lookup(ctx, id)
			was, _ := yt["unavailable"].(bool)
			gone := errors.Is(err, media.ErrYouTubeUnavailable)
			if err != nil && !gone {
				if was {
					broken = append(broken, YouTubeBroken{it.Kind, it.ID, it.Title, id})
				}
				continue
			}
			if gone {
				yt["unavailable"] = true
				broken = append(broken, YouTubeBroken{it.Kind, it.ID, it.Title, id})
			} else {
				delete(yt, "unavailable")
				yt["title"], yt["channel"] = m.Title, m.Channel
			}
			yt["checkedAt"] = s.now().UTC().Format(time.RFC3339)
			if gone == was && !gone {
				continue // unchanged and fine: nothing to write

			}
			raw, err := json.Marshal(fields)
			if err != nil {
				continue
			}
			doc.Fields = raw
			if err := s.content.Save(ctx, doc, false); errors.Is(err, ErrStale) {
				continue // an editor was faster; the next check looks again
			} else if err != nil {
				return nil, err
			}
			if gone != was {
				s.audit(ctx, AuditEntry{ActorEmail: "system", Action: "youtube_checked", EntityKind: string(it.Kind), EntityID: it.ID,
					Diff: map[string]any{"youtube.unavailable": map[string]any{"from": was, "to": gone}}})
			}
		}
		if page.Next == nil {
			break
		}
		after = page.Next
	}
	s.ytMu.Lock()
	s.ytBroken = broken
	s.ytMu.Unlock()
	return broken, nil
}

// youtubeBroken is the result of the last CheckYouTube (dashboard).
func (s *Service) youtubeBroken() []YouTubeBroken {
	s.ytMu.Lock()
	defer s.ytMu.Unlock()
	return s.ytBroken
}
