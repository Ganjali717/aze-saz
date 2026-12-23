package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"log/slog"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
	"github.com/Ganjali717/aze-saz/backend/internal/research"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
)

// ResearchImagePrefix is where research pictures live in the public bucket.
const researchImagePrefix = "research/images/"

// researchImageKey is the object key of a mirrored picture: derived from
// its source URL, so a second run finds it and downloads nothing.
func researchImageKey(source string) string {
	sum := sha256.Sum256([]byte(source))
	return researchImagePrefix + hex.EncodeToString(sum[:])[:20] + ".webp"
}

// commonsHost: research pictures and recordings come from Wikimedia
// Commons only; any other address is refused.
func commonsHost(raw string) bool {
	u, err := url.Parse(raw)
	return err == nil && u.Scheme == "https" && u.Host == "upload.wikimedia.org"
}

// mediaResearch puts the research media into the object store (EM 22.12,
// staging): the licensed research pictures are mirrored into the public
// bucket instead of being hotlinked from Commons, and the Commons
// recordings go through the media pipeline as drafts. Development and
// staging only; idempotent.
func mediaResearch(ctx context.Context, cfg config.Config, ms *mediaStack, logger *slog.Logger) error {
	if cfg.Env == config.EnvProduction {
		return fmt.Errorf("media research: not run when APP_ENV=%s", cfg.Env)
	}
	if strings.TrimSpace(cfg.MediaPublicBase) == "" {
		return fmt.Errorf("media research: MEDIA_PUBLIC_BASE is not set")
	}
	work, err := os.MkdirTemp("", "goyce-research-")
	if err != nil {
		return err
	}
	defer func() { _ = os.RemoveAll(work) }()

	// 1. Pictures.
	page, err := ms.content.Images().List(ctx, store.Query{Visibility: store.AllStates})
	if err != nil {
		return err
	}
	var mirrored, already, refused int
	var changed []domain.Image
	base := strings.TrimRight(cfg.MediaPublicBase, "/") + "/"
	for _, im := range page.Items {
		if strings.HasPrefix(im.URL, base) {
			already++
			continue
		}
		if im.Rights != domain.RightsOpen || len(im.Licenses) == 0 || !commonsHost(im.URL) {
			refused++
			logger.Warn("research image not mirrored (not open, no licence or not Commons)", "image", im.ID)
			continue
		}
		time.Sleep(time.Second) // politeness towards Wikimedia: one file a second
		key := researchImageKey(im.URL)
		if _, err := ms.store.Head(ctx, ms.pipeline.Buckets.Public, key); err != nil {
			if err := mirrorImage(ctx, ms, im.URL, key, work); err != nil {
				refused++
				logger.Warn("research image not mirrored", "image", im.ID, "err", err)
				continue
			}
			mirrored++
		} else {
			already++
		}
		im.URL = base + key
		changed = append(changed, im)
	}
	if len(changed) > 0 {
		d := store.Dataset{Images: changed}
		if _, err := research.KeepEditorChanges(ctx, &d, postgres.Lookup{Pool: ms.content.Pool()}); err != nil {
			return err
		}
		if _, err := postgres.Import(ctx, ms.content.Pool(), d); err != nil {
			return fmt.Errorf("media research: save images: %w", err)
		}
	}

	// 2. Commons recordings: drafts, queued for the media worker.
	queued, skipped := 0, 0
	for _, c := range commonsFiles {
		id := "media-" + c.Slug
		if ms.hasMedia(ctx, id) {
			continue
		}
		d := store.Dataset{Media: []domain.MediaAsset{{
			Editorial: domain.Editorial{Workflow: domain.WfDraft, SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, UpdatedAt: time.Now().UTC()},
			ID:        id, Slug: c.Slug, Title: c.Title, Type: c.Type, Kind: domain.MediaKind(c.Kind),
			License: opt(c.License), LicenseURL: opt(c.LicenseURL), Author: opt(c.Author), SourceURL: opt(c.Page),
		}}}
		// An editor's edit or deletion wins (EM 22.12).
		if _, err := research.KeepEditorChanges(ctx, &d, postgres.Lookup{Pool: ms.content.Pool()}); err != nil {
			return err
		}
		if len(d.Media) == 0 {
			continue
		}
		path := filepath.Join(work, c.Slug+filepath.Ext(strings.SplitN(c.URL, "?", 2)[0]))
		if err := download(ctx, c.URL, path); err != nil {
			logger.Warn("Commons recording not downloaded, skipped", "slug", c.Slug, "err", err)
			skipped++
			continue
		}
		if err := ingest(ctx, ms, d.Media[0], path, nil); err != nil {
			logger.Warn("Commons recording failed", "slug", c.Slug, "err", err)
			skipped++
			continue
		}
		queued++
	}
	logger.Info("research media in the object store", "images_total", len(page.Items), "images_mirrored", mirrored,
		"images_already", already, "images_refused", refused, "recordings_queued", queued, "recordings_skipped", skipped)
	return nil
}

// mirrorImage downloads a Commons picture, checks that it is an allowed
// image, re-encodes it as WebP (EXIF dropped, at most 1280 px wide) and puts
// it into the public bucket.
func mirrorImage(ctx context.Context, ms *mediaStack, source, key, work string) error {
	in := filepath.Join(work, "in")
	out := filepath.Join(work, "out.webp")
	defer func() { _ = os.Remove(in); _ = os.Remove(out) }()
	if err := download(ctx, source, in); err != nil {
		return err
	}
	typ, _, err := media.Detect(in)
	if err != nil {
		return err
	}
	if typ != media.TypeImage {
		return fmt.Errorf("not an image (%s)", typ)
	}
	if err := media.WebImage(ctx, in, out, 1280); err != nil {
		return err
	}
	f, err := os.Open(out) // #nosec G304 -- our own work file
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()
	st, err := f.Stat()
	if err != nil {
		return err
	}
	return ms.store.Put(ctx, ms.pipeline.Buckets.Public, key, f, st.Size(), "image/webp")
}

// hasMedia: the item has files or a job waiting, so it is not queued again.
func (ms *mediaStack) hasMedia(ctx context.Context, id string) bool {
	files, err := ms.repo.Files(ctx, []string{id})
	if err == nil && len(files[id]) > 0 {
		return true
	}
	j, ok, err := ms.repo.JobOf(ctx, id)
	return err == nil && ok && (j.Status == "queued" || j.Status == "processing" || j.Status == "done")
}
