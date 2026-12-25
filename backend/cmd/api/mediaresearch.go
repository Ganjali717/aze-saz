package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"maps"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
	"github.com/Ganjali717/aze-saz/backend/internal/research"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
)

// researchImagePrefix is where research pictures live in the public bucket.
const researchImagePrefix = "research/images/"

// researchImageKey is the object key of a mirrored picture: derived from
// its source URL, so a second run finds it and downloads nothing.
func researchImageKey(source string) string {
	sum := sha256.Sum256([]byte(source))
	return researchImagePrefix + hex.EncodeToString(sum[:])[:20] + ".webp"
}

// commonsHost: research pictures and recordings come from Wikimedia
// Commons only (originals on upload., renderings on thumb.); any other
// address is refused.
func commonsHost(raw string) bool {
	u, err := url.Parse(raw)
	return err == nil && u.Scheme == "https" && (u.Host == "upload.wikimedia.org" || u.Host == "thumb.wikimedia.org")
}

// needFFmpeg fails early in a container without ffmpeg: the api image has
// none, the pictures are re-encoded in the media worker.
func needFFmpeg() error {
	for _, bin := range []string{"ffmpeg", "ffprobe"} {
		if _, err := exec.LookPath(bin); err != nil {
			return fmt.Errorf("media research: %s is not installed in this container; run the command in media-worker "+
				"(docker compose exec media-worker api media research)", bin)
		}
	}
	return nil
}

// Why a picture or recording was left out on purpose.
const (
	skipNotOpen    = "not_open_or_no_licence"
	skipNotCommons = "address_not_wikimedia"
	skipMissing    = "not_found" // neither on Commons nor in az.wikipedia
	skipNotFree    = "not_free"  // no CC or PD licence on the file page
	skipNoRender   = "svg_without_png"
	skipEditor     = "changed_by_editor"
	skipInfected   = "infected" // archived by an earlier run
)

// mirrorReport counts what a run did. Skipped is on purpose, Failed is not:
// only Failed makes the command exit with an error.
type mirrorReport struct {
	Mirrored, Already, Failed int
	Rescanned                 int // published before the scan rule, now scanned
	Skipped                   map[string]int
}

func (r *mirrorReport) skip(why string) {
	if r.Skipped == nil {
		r.Skipped = map[string]int{}
	}
	r.Skipped[why]++
}

// reasons is "reason=n, reason=n" in a stable order.
func (r *mirrorReport) reasons() string {
	var out []string
	for _, k := range slices.Sorted(maps.Keys(r.Skipped)) {
		out = append(out, fmt.Sprintf("%s=%d", k, r.Skipped[k]))
	}
	return strings.Join(out, ", ")
}

// imageMirror copies research pictures into the public bucket. The fields
// are functions so that tests need neither network nor database.
type imageMirror struct {
	base   string // MEDIA_PUBLIC_BASE with a final slash
	bucket string
	store  storage.Store
	// Every picture is scanned before it reaches the public bucket (EM
	// 23.12). masters holds the marks of the scanned ones.
	scanner media.Scanner
	masters string
	work    string
	pause   time.Duration // between downloads: politeness towards Wikimedia
	logger  *slog.Logger
	// editable is false for a picture the editors changed or deleted.
	editable func(context.Context, domain.Image) (bool, error)
	// lookup asks Commons, lookupWiki az.wikipedia for what Commons lacks.
	lookup     func(context.Context, []string) (map[string]media.CommonsImage, error)
	lookupWiki func(context.Context, []string) (map[string]media.CommonsImage, error)
	fetch      func(ctx context.Context, url, path string) error
	save       func(context.Context, domain.Image) error
}

// run mirrors every picture it may. One picture's error is logged and
// counted, the others go on. A picture that is not free, or whose file is
// gone, is archived: the site shows no broken or unlicensed picture. It
// comes back as a draft when a later run may copy it. (Pictures are not
// edited in the CMS, so nobody else archives them.)
func (m *imageMirror) run(ctx context.Context, images []domain.Image) mirrorReport {
	var rep mirrorReport
	fail := func(im domain.Image, err error) {
		rep.Failed++
		m.logger.Error("research image failed", "image", im.ID, "file", im.File, "err", err)
	}
	skip := func(im domain.Image, why string) {
		rep.skip(why)
		m.logger.Warn("research image skipped", "image", im.ID, "file", im.File, "reason", why)
	}
	hide := func(im domain.Image, why string) {
		if im.Workflow != domain.WfArchived {
			im.Workflow = domain.WfArchived
			if err := m.save(ctx, im); err != nil {
				fail(im, fmt.Errorf("hide picture (%s): %w", why, err))
				return
			}
		}
		skip(im, why)
	}
	// rescan checks a picture that was published before the scan rule, once.
	// Infected: the file is deleted and the picture hidden.
	rescan := func(im domain.Image, key string) bool {
		done, err := m.rescan(ctx, key)
		if errors.Is(err, media.ErrInfected) {
			im.URL, im.Workflow = m.base+key, domain.WfArchived
			err = errors.Join(err, m.store.Delete(ctx, m.bucket, key), m.save(ctx, im))
		}
		if err != nil {
			fail(im, err)
			return false
		}
		if done {
			rep.Rescanned++
		}
		return true
	}
	var todo []domain.Image
	for _, im := range images {
		if strings.HasPrefix(im.URL, m.base) {
			if im.Workflow == domain.WfArchived {
				skip(im, skipInfected)
				continue
			}
			rep.Already++
			rescan(im, strings.TrimPrefix(im.URL, m.base))
			continue
		}
		if im.Rights != domain.RightsOpen || len(im.Licenses) == 0 {
			skip(im, skipNotOpen)
			continue
		}
		if !commonsHost(im.URL) {
			skip(im, skipNotCommons)
			continue
		}
		ok, err := m.editable(ctx, im)
		if err != nil {
			fail(im, err)
			continue
		}
		if !ok {
			skip(im, skipEditor)
			continue
		}
		todo = append(todo, im)
	}
	for batch := range slices.Chunk(todo, 50) {
		found, err := m.find(ctx, batch)
		if err != nil {
			for _, im := range batch {
				fail(im, err)
			}
			continue
		}
		for _, im := range batch {
			info, ok := found[im.File]
			if !ok {
				hide(im, skipMissing)
				continue
			}
			if !info.Free() {
				hide(im, skipNotFree)
				continue
			}
			src, err := info.Source()
			if err != nil {
				hide(im, skipNoRender)
				continue
			}
			if !commonsHost(src) {
				fail(im, errors.New("the Wikimedia API named a host that is not allowed"))
				continue
			}
			key := researchImageKey(im.URL)
			// Copied by an earlier run that could not save the address.
			if _, err := m.store.Head(ctx, m.bucket, key); err == nil {
				if !rescan(im, key) {
					continue
				}
				if err := m.saveAddress(ctx, im, key); err != nil {
					fail(im, err)
					continue
				}
				rep.Already++
				continue
			}
			select {
			case <-ctx.Done():
				fail(im, ctx.Err())
				continue
			case <-time.After(m.pause):
			}
			if err := m.copy(ctx, src, key); err != nil {
				if errors.Is(err, media.ErrInfected) {
					im.URL, im.Workflow = m.base+key, domain.WfArchived
					err = errors.Join(err, m.save(ctx, im))
				}
				fail(im, err)
				continue
			}
			if err := m.saveAddress(ctx, im, key); err != nil {
				fail(im, err)
				continue
			}
			rep.Mirrored++
		}
	}
	return rep
}

// scanMark is the object that says a published picture was scanned.
func scanMark(key string) string {
	return "research/scanned/" + strings.TrimSuffix(filepath.Base(key), ".webp") + ".txt"
}

func (m *imageMirror) mark(ctx context.Context, key string) error {
	const clean = "clean\n"
	return m.store.Put(ctx, m.masters, scanMark(key), strings.NewReader(clean), int64(len(clean)), "text/plain")
}

// rescan scans a published picture that has no mark yet; done says whether
// it did. A scanner without an answer leaves the picture for the next run.
func (m *imageMirror) rescan(ctx context.Context, key string) (done bool, err error) {
	if _, err := m.store.Head(ctx, m.masters, scanMark(key)); err == nil {
		return false, nil
	}
	body, _, err := m.store.Get(ctx, m.bucket, key, "")
	if err != nil {
		return false, fmt.Errorf("rescan: %w", err)
	}
	defer func() { _ = body.Close() }()
	path := filepath.Join(m.work, "rescan")
	defer func() { _ = os.Remove(path) }()
	f, err := os.Create(path) // #nosec G304 -- our own work file
	if err != nil {
		return false, err
	}
	_, err = io.Copy(f, body)
	if err = errors.Join(err, f.Close()); err != nil {
		return false, fmt.Errorf("rescan: %w", err)
	}
	if err := m.scanner.Scan(ctx, path); err != nil {
		return false, err
	}
	return true, m.mark(ctx, key)
}

// find looks the files up on Commons, then the missing ones in az.wikipedia.
func (m *imageMirror) find(ctx context.Context, images []domain.Image) (map[string]media.CommonsImage, error) {
	names := make([]string, len(images))
	for i, im := range images {
		names[i] = im.File
	}
	found, err := m.lookup(ctx, names)
	if err != nil {
		return nil, err
	}
	local := slices.DeleteFunc(names, func(n string) bool { _, ok := found[n]; return ok })
	if len(local) == 0 {
		return found, nil
	}
	more, err := m.lookupWiki(ctx, local)
	if err != nil {
		return nil, fmt.Errorf("az.wikipedia: %w", err)
	}
	out := maps.Clone(found)
	maps.Copy(out, more)
	return out, nil
}

func (m *imageMirror) saveAddress(ctx context.Context, im domain.Image, key string) error {
	im.URL = m.base + key
	if im.Workflow == domain.WfArchived {
		im.Workflow = domain.WfDraft // hidden by an earlier run
	}
	if err := m.save(ctx, im); err != nil {
		return fmt.Errorf("save address: %w", err)
	}
	return nil
}

// mediaResearch puts the research media into the object store (EM 22.12,
// staging): the licensed research pictures are mirrored into the public
// bucket instead of being hotlinked from Commons, and the Commons
// recordings go through the media pipeline as drafts. Development and
// staging only; idempotent. One error does not stop the run; the command
// fails at the end when anything failed (EM 23.12).
func mediaResearch(ctx context.Context, cfg config.Config, ms *mediaStack, logger *slog.Logger) error {
	if cfg.Env == config.EnvProduction {
		return fmt.Errorf("media research: not run when APP_ENV=%s", cfg.Env)
	}
	if strings.TrimSpace(cfg.MediaPublicBase) == "" {
		return fmt.Errorf("media research: MEDIA_PUBLIC_BASE is not set")
	}
	if ms.pipeline.Scanner == nil {
		return errors.New("media research: no virus scanner, nothing may be published unscanned: set SCAN_DIR (server) " +
			"or CLAMD_ADDR (docker compose --profile scan)")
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
	look := postgres.Lookup{Pool: ms.content.Pool()}
	mirror := newImageMirror(cfg.MediaPublicBase, ms, work, logger)
	pics := mirror.run(ctx, page.Items)

	// 2. Commons recordings: drafts, queued for the media worker.
	queued, present, failed := 0, 0, 0
	for _, c := range commonsFiles {
		id := "media-" + c.Slug
		if ms.hasMedia(ctx, id) {
			present++
			continue
		}
		d := store.Dataset{Media: []domain.MediaAsset{{
			Editorial: domain.Editorial{Workflow: domain.WfDraft, SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, UpdatedAt: time.Now().UTC()},
			ID:        id, Slug: c.Slug, Title: c.Title, Type: c.Type, Kind: domain.MediaKind(c.Kind),
			License: opt(c.License), LicenseURL: opt(c.LicenseURL), Author: opt(c.Author), SourceURL: opt(c.Page),
		}}}
		// An editor's edit or deletion wins (EM 22.12).
		if _, err := research.KeepEditorChanges(ctx, &d, look); err != nil {
			logger.Error("Commons recording failed", "slug", c.Slug, "err", err)
			failed++
			continue
		}
		if len(d.Media) == 0 {
			present++
			continue
		}
		path := filepath.Join(work, c.Slug+filepath.Ext(strings.SplitN(c.URL, "?", 2)[0]))
		if err := download(ctx, c.URL, path); err != nil {
			logger.Error("Commons recording not downloaded", "slug", c.Slug, "err", err)
			failed++
			continue
		}
		if err := ingest(ctx, ms, d.Media[0], path, nil); err != nil {
			logger.Error("Commons recording failed", "slug", c.Slug, "err", err)
			failed++
			continue
		}
		queued++
	}
	// 3. YouTube covers that are missing (cards from before the covers were
	// mirrored, failed downloads).
	all, err := ms.content.Media().List(ctx, store.Query{Visibility: store.AllStates})
	if err != nil {
		return err
	}
	covers, coversFailed := queuePosters(ctx, ms.repo, all.Items, logger)
	failed += coversFailed

	skipped := 0
	for _, n := range pics.Skipped {
		skipped += n
	}
	logger.Info("research media in the object store", "images_total", len(page.Items), "mirrored", pics.Mirrored,
		"already", pics.Already, "rescanned", pics.Rescanned, "skipped", skipped, "skipped_reasons", pics.reasons(), "failed", pics.Failed,
		"recordings_queued", queued, "recordings_already", present, "recordings_and_covers_failed", failed, "covers_queued", covers)
	if n := pics.Failed + failed; n > 0 {
		return fmt.Errorf("media research: %d failed, see the log; run it again to retry only those", n)
	}
	return nil
}

// copy downloads a Commons picture, checks that it is an allowed image and
// clean (ClamAV), re-encodes it as WebP (EXIF dropped, at most 1280 px wide) and puts
// it into the public bucket.
func (m *imageMirror) copy(ctx context.Context, source, key string) error {
	in := filepath.Join(m.work, "in")
	out := filepath.Join(m.work, "out.webp")
	defer func() { _ = os.Remove(in); _ = os.Remove(out) }()
	if err := m.fetch(ctx, source, in); err != nil {
		return err
	}
	typ, _, err := media.Detect(in)
	if err != nil {
		return err
	}
	if typ != media.TypeImage {
		return fmt.Errorf("not an image (%s)", typ)
	}
	if err := m.scanner.Scan(ctx, in); err != nil {
		return err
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
	if err := m.store.Put(ctx, m.bucket, key, f, st.Size(), "image/webp"); err != nil {
		return err
	}
	return m.mark(ctx, key)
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

func newImageMirror(publicBase string, ms *mediaStack, work string, logger *slog.Logger) *imageMirror {
	look := postgres.Lookup{Pool: ms.content.Pool()}
	return &imageMirror{
		base: strings.TrimRight(publicBase, "/") + "/", bucket: ms.pipeline.Buckets.Public,
		store: ms.store, scanner: ms.pipeline.Scanner, masters: ms.pipeline.Buckets.Masters, work: work, pause: time.Second, logger: logger,
		editable: func(ctx context.Context, im domain.Image) (bool, error) {
			d := store.Dataset{Images: []domain.Image{im}}
			_, err := research.KeepEditorChanges(ctx, &d, look)
			return len(d.Images) == 1, err
		},
		lookup: media.NewCommons().Images, lookupWiki: media.NewAzWikipedia().Images,
		fetch: download,
		save: func(ctx context.Context, im domain.Image) error {
			_, err := postgres.Import(ctx, ms.content.Pool(), store.Dataset{Images: []domain.Image{im}})
			return err
		},
	}
}

// mirrorEvery is how often the worker asks Wikimedia again about pictures
// it could not copy.
const mirrorEvery = 6 * time.Hour

// unmirrored lists the pictures the site would load from Wikimedia, which
// its CSP refuses.
func unmirrored(images []domain.Image) []domain.Image {
	var out []domain.Image
	for _, im := range images {
		if im.Workflow != domain.WfArchived && commonsHost(im.URL) {
			out = append(out, im)
		}
	}
	return out
}

// mirrorDue reports whether the worker may try now, and notes the try. The
// worker process starts every few seconds, so the note is a file.
func mirrorDue(stamp string, now time.Time) bool {
	if st, err := os.Stat(stamp); err == nil && now.Sub(st.ModTime()) < mirrorEvery {
		return false
	}
	if err := os.WriteFile(stamp, nil, 0o600); err != nil {
		return false
	}
	return os.Chtimes(stamp, now, now) == nil
}

// mirrorPending makes our own copies of new research pictures without a
// command (QA #220). Same rules as «api media research»: never in
// production, only free licences, scanned before anything is public.
func mirrorPending(ctx context.Context, cfg config.Config, ms *mediaStack, logger *slog.Logger) {
	if cfg.Env == config.EnvProduction || strings.TrimSpace(cfg.MediaPublicBase) == "" || ms.pipeline.Scanner == nil || needFFmpeg() != nil {
		return
	}
	page, err := ms.content.Images().List(ctx, store.Query{Visibility: store.AllStates})
	if err != nil {
		logger.Warn("research pictures", "err", err)
		return
	}
	todo := unmirrored(page.Items)
	if len(todo) == 0 || !mirrorDue(filepath.Join(cfg.MediaDir, "research-pictures.tried"), time.Now()) {
		return
	}
	work, err := os.MkdirTemp("", "goyce-research-")
	if err != nil {
		logger.Warn("research pictures", "err", err)
		return
	}
	defer func() { _ = os.RemoveAll(work) }()
	rep := newImageMirror(cfg.MediaPublicBase, ms, work, logger).run(ctx, todo)
	logger.Info("research pictures copied", "asked", len(todo), "mirrored", rep.Mirrored, "already", rep.Already, "skipped_reasons", rep.reasons(), "failed", rep.Failed)
}
