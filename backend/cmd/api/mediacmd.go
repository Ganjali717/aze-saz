package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
	"github.com/Ganjali717/aze-saz/backend/internal/seed"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
)

func mediaCmd(ctx context.Context, cfg config.Config, logger *slog.Logger, args []string) error {
	if len(args) == 0 {
		return errors.New(usage)
	}
	// Demo media (Commons + «Nümunə» samples) are development data only.
	if args[0] == "demo" && !seed.SampleAllowed(cfg.Env) {
		return fmt.Errorf("media demo: demo media are not loaded when APP_ENV=%s", cfg.Env)
	}
	if args[0] == "research" {
		if err := needFFmpeg(); err != nil {
			return err
		}
	}
	if cfg.DatabaseURL == "" {
		return errors.New("media: DATABASE_URL is not set")
	}
	pool, err := postgres.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	ms, err := openMedia(cfg, pool, logger)
	if err != nil {
		return err
	}
	if ms == nil {
		return errors.New("media: S3_ENDPOINT is not set")
	}
	switch args[0] {
	case "ingest":
		return ingestCmd(ctx, ms, pool, args[1:])
	case "demo":
		return demoMedia(ctx, ms, pool, logger)
	case "research":
		return mediaResearch(ctx, cfg, ms, logger)
	case "worker":
		// The media worker on its own (compose service "media-worker", M4.1):
		// one job at a time, queue in PostgreSQL, ffmpeg memory counted
		// against this container, not the API's.
		if len(args) > 1 && args[1] == "--drain" {
			ms.work(ctx, logger, true)
			mirrorPending(ctx, cfg, ms, logger)
			return nil
		}
		logger.Info("media worker started")
		ms.worker(ctx, logger)
		return nil
	}
	return errors.New(usage)
}

func ingestCmd(ctx context.Context, ms *mediaStack, pool interface{ Close() }, args []string) error {
	fs := flag.NewFlagSet("media ingest", flag.ContinueOnError)
	file := fs.String("file", "", "")
	slug := fs.String("slug", "", "")
	title := fs.String("title", "", "")
	kind := fs.String("kind", "audio", "")
	typ := fs.String("type", "diger", "")
	rights := fs.String("rights", "open", "")
	license := fs.String("license", "", "")
	licenseURL := fs.String("license-url", "", "")
	author := fs.String("author", "", "")
	sourceURL := fs.String("source-url", "", "")
	if err := fs.Parse(args); err != nil || *file == "" || *slug == "" || *title == "" {
		return errors.New(usage)
	}
	m := domain.MediaAsset{
		Editorial: domain.Editorial{Workflow: domain.WfDraft, SourceStatus: domain.SrcChecking, Rights: domain.Rights(*rights), UpdatedAt: time.Now().UTC()},
		ID:        "media-" + *slug, Slug: *slug, Title: *title, Type: *typ, Kind: domain.MediaKind(*kind),
		License: opt(*license), LicenseURL: opt(*licenseURL), Author: opt(*author), SourceURL: opt(*sourceURL),
	}
	return ingest(ctx, ms, m, *file, nil)
}

func opt(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// ingest writes the media item and runs its file through the pipeline.
func ingest(ctx context.Context, ms *mediaStack, m domain.MediaAsset, path string, rels []domain.Relation) error {
	d := store.Dataset{Media: []domain.MediaAsset{m}, Relations: rels}
	if _, err := postgres.Import(ctx, ms.content.Pool(), d); err != nil {
		return fmt.Errorf("media: save item: %w", err)
	}
	rnd := make([]byte, 16)
	_, _ = rand.Read(rnd)
	name := "cli-" + hex.EncodeToString(rnd)
	if err := copyTo(path, filepath.Join(ms.pipeline.Quarantine, name)); err != nil {
		return err
	}
	// Queued like an upload: the API's single worker transcodes it, so
	// there is never more than one ffmpeg job (M4.1 memory budget).
	return ms.repo.SetJob(ctx, m.ID, "queued", "", name, filepath.Base(path))
}

func copyTo(src, dst string) error {
	in, err := os.Open(src) // #nosec G304 -- operator-given file (CLI)
	if err != nil {
		return err
	}
	defer func() { _ = in.Close() }()
	out, err := os.OpenFile(dst, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0o600) // #nosec G304 -- server-generated name
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		_ = out.Close()
		return err
	}
	return out.Close()
}

// commonsFile is a freely licensed file from Wikimedia Commons. Licence and
// author are copied from the file page; files without a confirmed free
// licence are not listed (EM, night run).
type commonsFile struct {
	Slug, Title, Kind, Type, URL, Page, License, LicenseURL, Author string
}

var commonsFiles = []commonsFile{
	{
		Slug: "saz-sesi-commons", Title: "Saz səsi — alətin səslənmə nümunəsi", Kind: "audio", Type: "diger",
		URL:     "https://upload.wikimedia.org/wikipedia/commons/3/39/Saz_%28sonido_del_instrumento%29.ogg",
		Page:    "https://commons.wikimedia.org/wiki/File:Saz_(sonido_del_instrumento).ogg",
		License: "CC BY-SA 3.0", LicenseURL: "https://creativecommons.org/licenses/by-sa/3.0/", Author: "Poniol (Wikimedia Commons: Poniol60)",
	},
	{
		Slug: "uzundere-xalq-reqsi-commons", Title: "Uzundərə — Azərbaycan xalq rəqsi (səsyazma)", Kind: "audio", Type: "diger",
		URL:     "https://upload.wikimedia.org/wikipedia/commons/b/b5/Azerbaijan_folk_dance_Uzundara.ogg",
		Page:    "https://commons.wikimedia.org/wiki/File:Azerbaijan_folk_dance_Uzundara.ogg",
		License: "İctimai mülkiyyət (PD-AZ-exempt)", LicenseURL: "https://commons.wikimedia.org/wiki/Template:PD-AZ-exempt", Author: "Xalq musiqisi; müəllif göstərilməyib",
	},
	{
		Slug: "saz-ve-baglama-hekayesi-commons", Title: "Ankarada saz və bağlamanın hekayəsi (sənədli, türk dilində)", Kind: "video", Type: "senedli-film",
		URL:     "https://upload.wikimedia.org/wikipedia/commons/1/1b/Ankara%27da_Saz_ve_Ba%C4%9Flaman%C4%B1n_%C3%96yk%C3%BCs%C3%BC_-_Kaynak_Ki%C5%9Fi-_D%C3%BCndar_ALTUN_%28Dursun_%C5%9EAH%C4%B0N_2021%29.webm",
		Page:    "https://commons.wikimedia.org/wiki/File:Ankara%27da_Saz_ve_Ba%C4%9Flaman%C4%B1n_%C3%96yk%C3%BCs%C3%BC_-_Kaynak_Ki%C5%9Fi-_D%C3%BCndar_ALTUN_(Dursun_%C5%9EAH%C4%B0N_2021).webm",
		License: "CC BY 3.0 (YouTube CC-BY)", LicenseURL: "https://creativecommons.org/licenses/by/3.0/", Author: "Dursun Şahin (Giresun Universiteti, «Yarınlar İçin Dünümüz» layihəsi)",
	},
}

// demoMedia loads the demo media once (items that already have files are
// skipped): the Commons files above, published with their attribution, and
// generated «Nümunə» files for the sample media items of the seed — a test
// tone or test picture, never presented as a real performance.
func demoMedia(ctx context.Context, ms *mediaStack, pool interface{ Close() }, logger *slog.Logger) error {
	work, err := os.MkdirTemp("", "goyce-demo-")
	if err != nil {
		return err
	}
	defer func() { _ = os.RemoveAll(work) }()
	// Done or waiting in the queue: a restart must not queue it again.
	has := func(id string) bool {
		files, err := ms.repo.Files(ctx, []string{id})
		if err == nil && len(files[id]) > 0 {
			return true
		}
		j, ok, err := ms.repo.JobOf(ctx, id)
		return err == nil && ok && (j.Status == "queued" || j.Status == "processing")
	}
	done, skipped := 0, 0
	for _, c := range commonsFiles {
		id := "media-" + c.Slug
		if has(id) {
			continue
		}
		path := filepath.Join(work, c.Slug+filepath.Ext(strings.SplitN(c.URL, "?", 2)[0]))
		if err := download(ctx, c.URL, path); err != nil {
			logger.Warn("demo media: Commons file not downloaded, skipped", "slug", c.Slug, "err", err)
			skipped++
			continue
		}
		m := domain.MediaAsset{
			Editorial: domain.Editorial{Workflow: domain.WfPublished, SourceStatus: domain.SrcConfirmed, Rights: domain.RightsOpen, UpdatedAt: time.Now().UTC()},
			ID:        id, Slug: c.Slug, Title: c.Title, Type: c.Type, Kind: domain.MediaKind(c.Kind),
			License: opt(c.License), LicenseURL: opt(c.LicenseURL), Author: opt(c.Author), SourceURL: opt(c.Page),
		}
		if err := ingest(ctx, ms, m, path, nil); err != nil {
			logger.Warn("demo media: Commons file failed", "slug", c.Slug, "err", err)
			skipped++
			continue
		}
		done++
	}
	d, err := seed.Load()
	if err != nil {
		return err
	}
	for i, m := range d.Media {
		if has(m.ID) {
			continue
		}
		path := filepath.Join(work, m.ID+".mp4")
		if err := sampleFile(ctx, m.Kind, path, i); err != nil {
			return err
		}
		rnd := make([]byte, 8)
		_, _ = rand.Read(rnd)
		name := "demo-" + hex.EncodeToString(rnd)
		if err := copyTo(path, filepath.Join(ms.pipeline.Quarantine, name)); err != nil {
			return err
		}
		if err := ms.repo.SetJob(ctx, m.ID, "queued", "", name, "numune-"+m.ID+".mp4"); err != nil {
			return fmt.Errorf("demo media %s: %w", m.ID, err)
		}
		done++
	}
	logger.Info("demo media queued", "queued", done, "commons_skipped", skipped)
	return nil
}

func download(ctx context.Context, url, path string) error {
	// Wikimedia answers 429 when asked too fast: wait as told (Retry-After,
	// at most 30 s) and try again, three times in all.
	var err error
	for attempt := 0; attempt < 3; attempt++ {
		var wait time.Duration
		if wait, err = downloadOnce(ctx, url, path); err == nil || wait == 0 {
			return err
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(wait):
		}
	}
	return err
}

// downloadOnce returns how long to wait before a retry (0: do not retry).
func downloadOnce(ctx context.Context, url, path string) (time.Duration, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Minute)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return 0, err
	}
	req.Header.Set("User-Agent", media.WikimediaUserAgent)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return 0, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode == http.StatusTooManyRequests || resp.StatusCode == http.StatusServiceUnavailable {
		wait := 5 * time.Second
		if s, err := strconv.Atoi(resp.Header.Get("Retry-After")); err == nil && s > 0 {
			wait = time.Duration(min(s, 30)) * time.Second
		}
		return wait, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	if resp.StatusCode != http.StatusOK {
		return 0, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	f, err := os.Create(path) // #nosec G304 -- temp dir
	if err != nil {
		return 0, err
	}
	if _, err := io.Copy(f, io.LimitReader(resp.Body, 1<<30)); err != nil {
		_ = f.Close()
		return 0, err
	}
	return 0, f.Close()
}

// sampleFile makes a short synthetic file: tones for audio, a test card
// with a tone for video. Each item gets a different pitch.
func sampleFile(ctx context.Context, kind domain.MediaKind, path string, n int) error {
	freq := 196 + 30*(n%8)
	tone := fmt.Sprintf("sine=frequency=%d:duration=20,volume=0.4", freq)
	args := []string{"-nostdin", "-loglevel", "error", "-y"}
	switch kind {
	case domain.MediaAudio:
		args = append(args, "-f", "lavfi", "-i", fmt.Sprintf("aevalsrc=0.3*sin(%d*2*PI*t)*(0.6+0.4*sin(2*PI*t*1.5))|0.3*sin(%d*2*PI*t)*(0.6+0.4*sin(2*PI*t*1.5)):d=20", freq, freq*3/2),
			"-c:a", "aac", "-b:a", "128k", path)
	default:
		args = append(args, "-f", "lavfi", "-i", "testsrc2=duration=20:size=1280x720:rate=25", "-f", "lavfi", "-i", tone,
			"-shortest", "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", path)
	}
	cmd := exec.CommandContext(ctx, "ffmpeg", args...) // #nosec G204 -- fixed arguments
	if out, err := cmd.CombinedOutput(); err != nil {
		return fmt.Errorf("sample file: %w: %s", err, out)
	}
	return nil
}
