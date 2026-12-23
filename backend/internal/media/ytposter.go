package media

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// thumbsBase is the only place a YouTube cover is read from, by the media
// worker, once per video. Visitors get our copy: the page makes no request
// to YouTube before a click (EM 23.12).
const thumbsBase = "https://i.ytimg.com"

const maxThumb = 2 << 20

// YouTubeThumbs downloads video covers: a fixed host, no redirects, 15 s,
// at most 2 MB. Never the video itself.
type YouTubeThumbs struct {
	Client *http.Client
	// Base is for tests only (an httptest server); empty in production.
	Base string
}

// NewYouTubeThumbs returns the production client.
func NewYouTubeThumbs() *YouTubeThumbs {
	return &YouTubeThumbs{Client: &http.Client{
		Timeout: 15 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return errors.New("youtube: redirects are not followed")
		},
	}}
}

// Fetch saves the cover (hqdefault.jpg) of a video to path.
func (y *YouTubeThumbs) Fetch(ctx context.Context, id, path string) error {
	if !ValidYouTubeID(id) {
		return ErrNotYouTube
	}
	base := thumbsBase
	if y.Base != "" {
		base = y.Base
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"/vi/"+id+"/hqdefault.jpg", nil)
	if err != nil {
		return err
	}
	res, err := y.Client.Do(req)
	if err != nil {
		return fmt.Errorf("youtube: cover: %w", err)
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK { // 404 comes with a grey placeholder
		return fmt.Errorf("youtube: cover: HTTP %d", res.StatusCode)
	}
	b, err := io.ReadAll(io.LimitReader(res.Body, maxThumb+1))
	if err != nil {
		return fmt.Errorf("youtube: cover: %w", err)
	}
	if len(b) > maxThumb {
		return errors.New("youtube: cover is too large")
	}
	return os.WriteFile(path, b, 0o600)
}

// IsYouTubePoster reports whether f is the mirrored cover of a video: a
// poster whose variant is the video ID (an uploaded video's own poster has
// no variant).
func IsYouTubePoster(f domain.MediaFile) bool { return f.Role == "poster" && f.Variant != "" }

// YouTubePoster handles a queued cover job: the cover of m's video is
// re-encoded as WebP into the public bucket and listed among m's files in
// place of an older cover; files of an upload stay.
func (p *Pipeline) YouTubePoster(ctx context.Context, m domain.MediaAsset, have []domain.MediaFile, thumbs *YouTubeThumbs) (err error) {
	defer func() {
		status, msg := "ready", ""
		if errors.Is(err, ErrScanPending) { // nothing stored; claimed again in 10 min
			status, msg = "scanning", publicError(err)
		} else if err != nil {
			status, msg = "failed", publicError(err)
		}
		if jerr := p.Repo.SetJob(context.WithoutCancel(ctx), m.ID, status, msg, "", ""); jerr != nil && err == nil {
			err = jerr
		}
	}()
	if m.YouTube == nil {
		return errors.New("media: the job has no file and the item no YouTube video")
	}
	if m.Rights != domain.RightsOpen {
		return errors.New("youtube: only open material has a public cover")
	}
	work, err := os.MkdirTemp(p.Quarantine, "work-")
	if err != nil {
		return err
	}
	defer func() { _ = os.RemoveAll(work) }()
	in, out := filepath.Join(work, "in"), filepath.Join(work, "poster.webp")
	if err := thumbs.Fetch(ctx, m.YouTube.ID, in); err != nil {
		return err
	}
	if typ, _, err := Detect(in); err != nil {
		return err
	} else if typ != TypeImage {
		return ErrUnsupported
	}
	// Nothing fetched from outside reaches the public bucket unscanned (EM
	// 23.12). Fail-closed, as for uploads.
	if p.Scanner == nil {
		return fmt.Errorf("%w: no virus scanner configured", ErrScanPending)
	}
	if err := p.Scanner.Scan(ctx, in); err != nil {
		return err
	}
	if err := WebImage(ctx, in, out, 480); err != nil {
		return err
	}
	w, h, err := ImageSize(ctx, out)
	if err != nil {
		return err
	}
	// Not the ID itself: it may start with "-" or "_".
	sum := sha256.Sum256([]byte("youtube:" + m.YouTube.ID))
	key := "m/" + hex.EncodeToString(sum[:])[:16] + "/youtube.webp"
	size, err := putFile(ctx, p.Store, p.Buckets.Public, key, out, "image/webp")
	if err != nil {
		return err
	}
	files := []domain.MediaFile{{MediaID: m.ID, Role: "poster", Variant: m.YouTube.ID, Bucket: p.Buckets.Public, Key: key, Mime: "image/webp", Bytes: size, Width: w, Height: h}}
	for _, f := range have {
		if !IsYouTubePoster(f) {
			files = append(files, f)
		}
	}
	if err := p.Repo.ReplaceFiles(ctx, m.ID, files); err != nil {
		return err
	}
	p.Logger.InfoContext(ctx, "YouTube cover mirrored", "media", m.ID, "video", m.YouTube.ID)
	return nil
}
