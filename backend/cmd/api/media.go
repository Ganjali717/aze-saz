package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/httpapi"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
	"github.com/Ganjali717/aze-saz/backend/internal/mediaurl"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
	"github.com/Ganjali717/aze-saz/backend/internal/uploads"
)

// mediaStack is the M3.5 wiring: object store, pipeline and URL builder.
type mediaStack struct {
	store    storage.Multipart
	pipeline *media.Pipeline
	repo     *postgres.MediaRepo
	cms      *postgres.CMS
	content  *postgres.Store
	urls     media.URLs
	secret   []byte
}

// openMedia returns nil when S3 is not configured (the API then serves no
// files and the CMS refuses uploads).
func openMedia(cfg config.Config, pool *pgxpool.Pool, logger *slog.Logger) (*mediaStack, error) {
	if cfg.S3Endpoint == "" || pool == nil {
		logger.Info("media pipeline disabled: no S3_ENDPOINT or no database")
		return nil, nil
	}
	st, err := storage.NewS3(storage.Config{Endpoint: cfg.S3Endpoint, Region: cfg.S3Region, AccessKey: cfg.S3AccessKey, SecretKey: cfg.S3SecretKey, Browser: cfg.S3BrowserEndpoint})
	if err != nil {
		return nil, err
	}
	var secret []byte
	if cfg.MediaHMACSecret != "" {
		if secret, err = mediaurl.ParseSecret(cfg.MediaHMACSecret); err != nil {
			return nil, err
		}
	} else if cfg.Env == config.EnvProduction {
		return nil, errors.New("media: MEDIA_HMAC_SECRET is required in production")
	}
	if err := os.MkdirAll(cfg.QuarantineDir, 0o750); err != nil {
		return nil, fmt.Errorf("media: quarantine dir: %w", err)
	}
	cmsRepo := postgres.NewCMS(pool)
	repo := cmsRepo.Media()
	// Virus scan of files kept as they are (PDF): the host helper's scan
	// directory in production (EM/Infra I3), clamd in the dev stack, else
	// none — then such files wait as «scanning» (fail-closed).
	var scanner media.Scanner
	scanMode := "none (fail-closed)"
	switch {
	case cfg.ScanDir != "":
		scanner, scanMode = media.ScanDir{Dir: cfg.ScanDir}, "scan-dir"
	case cfg.ClamdAddr != "":
		scanner, scanMode = media.Clamd{Addr: cfg.ClamdAddr}, "clamd"
	}
	m := &mediaStack{
		store:    st,
		repo:     repo,
		cms:      cmsRepo,
		content:  postgres.New(pool),
		secret:   secret,
		pipeline: &media.Pipeline{Store: st, Buckets: buckets(cfg), Repo: repo, Scanner: scanner, Quarantine: cfg.QuarantineDir, Logger: logger},
	}
	m.urls = media.URLs{PublicBase: cfg.MediaPublicBase, SignedBase: cfg.MediaSignedBase, Secret: secret, Buckets: buckets(cfg), Now: time.Now, Files: repo.Files}
	logger.Info("media pipeline", "s3_endpoint", cfg.S3Endpoint, "virus_scan", scanMode, "signed_urls", len(secret) > 0)
	return m, nil
}

func (m *mediaStack) item(ctx context.Context, id string) (domain.MediaAsset, error) {
	items, err := m.content.Media().ByIDs(ctx, []string{id}, store.AllStates)
	if err != nil {
		return domain.MediaAsset{}, err
	}
	if len(items) == 0 {
		return domain.MediaAsset{}, errors.New("media: no such item")
	}
	return items[0], nil
}

// options for the HTTP layer.
func (m *mediaStack) options(cfg config.Config) *httpapi.MediaOptions {
	return &httpapi.MediaOptions{
		Store: m.store, Buckets: buckets(cfg), Secret: m.secret, Quarantine: cfg.QuarantineDir,
		ServeSigned: cfg.Env == config.EnvDevelopment && len(m.secret) > 0,
		Enqueue: func(ctx context.Context, id, name, orig string) error {
			if _, err := m.item(ctx, id); err != nil {
				return err
			}
			// A file that still waits is replaced: nobody will process it.
			before, err := m.repo.Waiting(ctx, id)
			if err != nil {
				return err
			}
			if err := m.repo.SetJob(ctx, id, "queued", "", name, orig); err != nil {
				return err
			}
			if before != "" && before != name {
				m.pipeline.Discard(ctx, before)
			}
			return nil
		},
		Uploads: m.uploads(cfg),
		Scan: func(ctx context.Context, id string) (string, error) {
			job, _, err := m.repo.JobOf(ctx, id)
			return job.Scan, err
		},
		Job: func(ctx context.Context, id string) (any, error) {
			job, ok, err := m.repo.JobOf(ctx, id)
			if err != nil {
				return nil, err
			}
			files, err := m.repo.Files(ctx, []string{id})
			if err != nil {
				return nil, err
			}
			type fileView struct {
				Role, Variant, Bucket, Mime string
				Bytes                       int64
			}
			var fv []fileView
			for _, f := range files[id] {
				fv = append(fv, fileView{f.Role, f.Variant, f.Bucket, f.Mime, f.Bytes})
			}
			out := map[string]any{"files": fv}
			if ok {
				out["job"] = job
			}
			return out, nil
		},
		Thumb: func(ctx context.Context, id string, width int) (string, string, error) {
			files, err := m.repo.Files(ctx, []string{id})
			if err != nil {
				return "", "", err
			}
			var best *domain.MediaFile
			for _, f := range files[id] {
				if f.Role != "image" && f.Role != "poster" {
					continue
				}
				// The narrowest that is wide enough, else the widest.
				if best == nil || (f.Width >= width && (best.Width < width || f.Width < best.Width)) || (f.Width > best.Width && best.Width < width) {
					best = &f
				}
			}
			if best == nil {
				return "", "", cms.ErrNotFound
			}
			return best.Bucket, best.Key, nil
		},
		Original: func(ctx context.Context, id string) (string, string, error) {
			files, err := m.repo.Files(ctx, []string{id})
			if err != nil {
				return "", "", err
			}
			for _, f := range files[id] {
				if f.Role == "original" {
					return f.Bucket, f.Key, nil
				}
			}
			return "", "", errors.New("media: no original file")
		},
		Rights: func(ctx context.Context, id string) (domain.Rights, error) {
			it, err := m.item(ctx, id)
			return it.Rights, err
		},
	}
}

// uploads in parts, nil without a quarantine bucket.
func (m *mediaStack) uploads(cfg config.Config) *uploads.Service {
	if cfg.S3QuarantineBucket == "" {
		return nil
	}
	return &uploads.Service{Store: m.store, Bucket: cfg.S3QuarantineBucket, Repo: m.cms.Uploads(), Now: time.Now}
}

// worker processes queued uploads, one at a time.
func (m *mediaStack) worker(ctx context.Context, logger *slog.Logger) {
	m.work(ctx, logger, false)
}

// work transcodes queued media one job at a time. With drain it returns
// once the queue is empty, so the process ends and frees its memory
// (compose media-worker: 0 in idle, EM M4.1).
func (m *mediaStack) work(ctx context.Context, logger *slog.Logger, drain bool) {
	if n, err := m.repo.ResetStale(ctx, time.Now().Add(-30*time.Minute)); err == nil && n > 0 {
		logger.Info("media jobs requeued", "count", n)
	}
	if n, err := m.pipeline.Sweep(time.Now().Add(-24 * time.Hour)); err != nil {
		logger.Warn("old work folders", "err", err)
	} else if n > 0 {
		logger.Info("work folders of a killed worker removed", "count", n)
	}
	var looked time.Time
	for {
		// Every change of rights is found here, also one that did not go
		// through the editor (CSV, an import) or was made before.
		if time.Since(looked) > 30*time.Second {
			looked = time.Now()
			m.followPublications(ctx, logger)
			if n, err := m.repo.QueueRights(ctx, "", m.pipeline.Buckets); err != nil {
				logger.Warn("media rights", "err", err)
			} else if n > 0 {
				logger.Info("media files do not fit the rights: queued", "count", n)
			}
		}
		id, qname, orig, ok, err := m.repo.Claim(ctx)
		if err != nil {
			logger.Warn("media queue", "err", err)
		}
		if ok {
			it, err := m.item(ctx, id)
			switch {
			case err != nil:
			case qname == "": // no upload: the rights changed, or a YouTube video has no cover
				err = m.fileless(ctx, it)
			default:
				_, err = m.pipeline.Process(ctx, id, it.Rights, qname, orig)
			}
			switch {
			case errors.Is(err, media.ErrInfected):
				logger.Warn("infected file deleted", "media", id)
				if aerr := m.cms.Audit(context.WithoutCancel(ctx), cms.AuditEntry{ActorEmail: "system", Action: "media_infected",
					EntityKind: string(domain.KindMedia), EntityID: id, Diff: map[string]any{"file": orig}}); aerr != nil {
					logger.Error("audit entry of an infected file", "media", id, "err", aerr)
				}
			case errors.Is(err, media.ErrScanPending):
				logger.Warn("media job waits for the virus scan (retried in 10 min)", "media", id, "err", err)
			case err != nil:
				logger.Warn("media job failed", "media", id, "err", err)
			}
			continue
		}
		if drain {
			return
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(3 * time.Second):
		}
	}
}

// followPublications gives PDFs the rights of their publications where a
// change did not come through the editor.
func (m *mediaStack) followPublications(ctx context.Context, logger *slog.Logger) {
	changes, err := m.cms.FollowPublicationRights(ctx, "")
	if err != nil {
		logger.Warn("rights of PDFs", "err", err)
	}
	for _, c := range changes {
		if err := m.cms.Audit(ctx, c.Entry()); err != nil {
			logger.Error("audit entry of a PDF's rights", "media", c.MediaID, "err", err)
		}
	}
}

// fileless handles a job without an upload.
func (m *mediaStack) fileless(ctx context.Context, it domain.MediaAsset) error {
	files, err := m.repo.Files(ctx, []string{it.ID})
	if err != nil {
		return err
	}
	have := files[it.ID]
	if err := m.pipeline.FitRights(ctx, it, have); err != nil || it.YouTube == nil || it.Rights != domain.RightsOpen {
		return err
	}
	for _, f := range have {
		if media.IsYouTubePoster(f) && f.Variant == it.YouTube.ID && f.Bucket == m.pipeline.Buckets.Public {
			return nil
		}
	}
	if files, err = m.repo.Files(ctx, []string{it.ID}); err != nil {
		return err
	}
	return m.pipeline.YouTubePoster(ctx, it, files[it.ID], media.NewYouTubeThumbs())
}

// queuePosters queues the covers of items that play from YouTube and have
// none of the current video.
func queuePosters(ctx context.Context, repo *postgres.MediaRepo, items []domain.MediaAsset, logger *slog.Logger) (queued, failed int) {
	for _, m := range items {
		if m.YouTube == nil || m.YouTube.Unavailable || m.Rights != domain.RightsOpen {
			continue
		}
		ok, err := repo.QueueYouTubePoster(ctx, m.ID, m.YouTube.ID)
		if err != nil {
			logger.Error("YouTube cover not queued", "media", m.ID, "err", err)
			failed++
		} else if ok {
			queued++
		}
	}
	return queued, failed
}

// catalog attaches file URLs to media cards.
func (m *mediaStack) catalog(c *service.Catalog) *service.Catalog {
	return c.WithMediaFiles(m.urls.For).WithPDFs(func(ctx context.Context, ids []string) (map[string]service.PDFFile, error) {
		files, err := m.repo.Files(ctx, ids)
		if err != nil {
			return nil, err
		}
		out := map[string]service.PDFFile{}
		for id, fs := range files {
			for _, f := range fs {
				if f.Role == "original" && f.Mime == "application/pdf" {
					out[id] = service.PDFFile{Bucket: f.Bucket, Key: f.Key, Bytes: f.Bytes}
				}
			}
		}
		return out, nil
	})
}

// buckets are the bucket names from configuration (S3_BUCKET_*).
func buckets(cfg config.Config) storage.Names {
	return storage.Names{Public: cfg.S3BucketPublic, Protected: cfg.S3BucketProtected, Masters: cfg.S3BucketMasters, Quarantine: cfg.S3QuarantineBucket}
}

// uploadOrigin is where the browser sends large files; "" when that is off.
func uploadOrigin(cfg config.Config) string {
	if cfg.S3QuarantineBucket == "" {
		return ""
	}
	return cfg.S3BrowserEndpoint
}

// storageInit prepares the object store. Development creates the buckets
// and lets the dev site read the public one from the browser (CORS).
// Staging and production never create anything: Infra owns their buckets
// and CORS, so a missing or inaccessible bucket stops the start (fail fast).
func storageInit(ctx context.Context, cfg config.Config, logger *slog.Logger) error {
	if cfg.S3Endpoint == "" {
		return errors.New("storage init: S3_ENDPOINT is not set")
	}
	st, err := storage.NewS3(storage.Config{Endpoint: cfg.S3Endpoint, Region: cfg.S3Region, AccessKey: cfg.S3AccessKey, SecretKey: cfg.S3SecretKey})
	if err != nil {
		return err
	}
	return prepareStorage(ctx, st, cfg, logger, 30, 2*time.Second)
}

func prepareStorage(ctx context.Context, st storage.Multipart, cfg config.Config, logger *slog.Logger, tries int, wait time.Duration) error {
	names := buckets(cfg).All()
	if cfg.Env != config.EnvDevelopment {
		if err := st.CheckBuckets(ctx, names); err != nil {
			return fmt.Errorf("storage init (APP_ENV=%s): %w; the buckets are created by Infra, not by the API — check S3_BUCKET_* and the access key", cfg.Env, err)
		}
		if cfg.S3QuarantineBucket == "" {
			logger.Warn("uploads in parts are off: S3_QUARANTINE_BUCKET is not set, files over 90 MB cannot pass Cloudflare")
		}
		logger.Info("storage ready", "buckets", strings.Join(names, ","), "created", false)
		return nil
	}
	var lastErr error
	for i := 0; i < tries; i++ { // the object store may still be starting
		if lastErr = st.EnsureBuckets(ctx, names); lastErr == nil {
			break
		}
		time.Sleep(wait)
	}
	if lastErr != nil {
		return lastErr
	}
	// :8080 is the default `docker compose up` (API serves the site), :5173
	// the Vite `dev` profile, :4173 the e2e run.
	origins := []string{cfg.BaseURL, "http://localhost:8080", "http://127.0.0.1:8080", "http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4173", "http://127.0.0.1:4173"}
	if err := st.SetCORS(ctx, cfg.S3BucketPublic, origins); err != nil {
		return err
	}
	if err := st.SetUploadCORS(ctx, cfg.S3QuarantineBucket, origins); err != nil {
		return err
	}
	logger.Info("storage ready", "buckets", strings.Join(names, ","), "created", true)
	return nil
}
