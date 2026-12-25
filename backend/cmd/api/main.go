// Command api runs the portal's HTTP API.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"runtime/debug"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/httpapi"
	"github.com/Ganjali717/aze-saz/backend/internal/mail"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
	"github.com/Ganjali717/aze-saz/backend/internal/seed"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/memory"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
	"github.com/Ganjali717/aze-saz/backend/internal/web"
)

// Set at build time: -ldflags "-X main.version=... -X main.commit=...".
var (
	version = "dev"
	commit  = "unknown"
)

const shutdownTimeout = 10 * time.Second

// defaultMemLimit is the soft heap limit when GOMEMLIMIT is not set: the
// API's budget is 120 MB idle / 300 MB peak (EM M4.1), so the GC works
// harder before the container limit is near.
const defaultMemLimit = 250 << 20

func main() {
	if os.Getenv("GOMEMLIMIT") == "" {
		debug.SetMemoryLimit(defaultMemLimit)
	}
	if err := run(os.Args[1:]); err != nil {
		// Errors pass through the redacting logger: no DSN reaches stderr/stdout.
		slog.Error("api stopped", "err", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}

	logger := newLogger(cfg.LogFormat)
	slog.SetDefault(logger)
	if w := cfg.TurnstileWarning(); w != "" {
		logger.Warn(w)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	cmd := "serve"
	if len(args) > 0 {
		cmd, args = args[0], args[1:]
	}
	switch cmd {
	case "serve":
		if len(args) > 0 {
			return errors.New(usage)
		}
		return serve(ctx, cfg, logger)
	case "start":
		if len(args) > 0 {
			return errors.New(usage)
		}
		return start(ctx, cfg, logger)
	case "health":
		return health(ctx, cfg)
	case "dev":
		return devCmd(ctx, cfg, logger, args)
	case "migrate":
		return migrateCmd(ctx, cfg, logger, args)
	case "seed":
		if len(args) > 0 {
			return errors.New(usage)
		}
		return seedCmd(ctx, cfg, logger)
	case "import":
		return importCmd(ctx, cfg, logger, args)
	case "sample":
		switch {
		case len(args) == 1 && args[0] == "purge":
			return samplePurge(ctx, cfg, logger)
		case len(args) == 1 && args[0] == "check":
			return sampleCheck(ctx, cfg, logger)
		}
		return errors.New(usage)
	case "reference":
		if len(args) != 1 || args[0] != "sync" {
			return errors.New(usage)
		}
		return referenceSync(ctx, cfg, logger)
	case "user":
		return userCmd(ctx, cfg, logger, args)
	case "cleanup":
		return cleanupCmd(ctx, cfg, logger)
	case "storage":
		if len(args) != 1 || args[0] != "init" {
			return errors.New(usage)
		}
		return storageInit(ctx, cfg, logger)
	case "media":
		return mediaCmd(ctx, cfg, logger, args)
	default:
		return errors.New(usage)
	}
}

func serve(ctx context.Context, cfg config.Config, logger *slog.Logger) error {
	st, pool, closeStore, err := openStore(ctx, cfg, logger)
	if err != nil {
		return err
	}
	defer closeStore()
	cmsSvc, err := openCMS(cfg, pool, logger)
	if err != nil {
		return err
	}
	if cmsSvc != nil {
		go housekeeping(ctx, cmsSvc, logger)
		go publishing(ctx, cmsSvc, logger)
	}
	ms, err := openMedia(cfg, pool, logger)
	if err != nil {
		return err
	}
	catalog := service.NewCatalog(st)
	if pool != nil {
		catalog = catalog.WithTranslations(postgres.NewCMS(pool).Ready)
	}
	var mediaOpts *httpapi.MediaOptions
	if ms != nil {
		catalog = ms.catalog(catalog)
		mediaOpts = ms.options(cfg)
		// MEDIA_WORKER=off: a separate `api media worker` process transcodes
		// (docker compose); otherwise this process does, one job at a time.
		if os.Getenv("MEDIA_WORKER") != "off" {
			go ms.worker(ctx, logger)
		}
	}
	var webHandler http.Handler
	if cfg.WebDir != "" {
		site, err := openWeb(cfg.WebDir, cfg.BaseURL, catalog, cmsSvc.SEOFor, ownPage(cmsSvc))
		if err != nil {
			return err
		}
		site.Theme = func(ctx context.Context) web.Built {
			_, v, err := cmsSvc.PublicTheme(ctx)
			if err != nil {
				return web.Built{} // the built-in look
			}
			return web.Built{Theme: v, Pages: cmsSvc.BuiltPages(ctx)}
		}
		webHandler = site
		logger.Info("serving the SPA", "dir", cfg.WebDir)
	}
	var turnstile httpapi.Turnstile
	if cfg.TurnstileSecret != "" {
		turnstile = httpapi.TurnstileHTTP{Secret: cfg.TurnstileSecret, Client: &http.Client{Timeout: 10 * time.Second}}
	}

	srv := &http.Server{
		Addr: cfg.Addr,
		// One CSP owner for every answer (audit A-008).
		Handler: web.SecurityHeaders(httpapi.New(httpapi.Options{
			Logger:           logger,
			Build:            httpapi.BuildInfo{Version: version, Commit: commit},
			Catalog:          catalog,
			Ready:            readiness(st, cfg.MediaDir),
			TrustedProxy:     cfg.TrustedProxy,
			Env:              cfg.Env,
			BaseURL:          cfg.BaseURL,
			CMS:              cmsSvc,
			Turnstile:        turnstile,
			TurnstileSiteKey: cfg.TurnstileSiteKey,
			Media:            mediaOpts,
			Web:              webHandler,
			// Public answers for 30 s (bounded LRU): CMS edits show within that.
			PublicCacheTTL: 30 * time.Second,
		}), web.CSP(uploadOrigin(cfg), cfg.MediaPublicBase, cfg.MediaSignedBase)),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		logger.Info("api listening", "addr", cfg.Addr, "env", cfg.Env, "base_url", cfg.BaseURL, "version", version, "commit", commit)
		errCh <- srv.ListenAndServe()
	}()

	select {
	case err := <-errCh:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return nil
	case <-ctx.Done():
	}

	logger.Info("shutting down")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()
	err = srv.Shutdown(shutdownCtx)
	if cmsSvc != nil {
		cmsSvc.WaitMail() // each has a minute at most
	}
	return err
}

// openStore returns the content store: PostgreSQL when DATABASE_URL is set
// (required in production), otherwise the sample data in memory
// (development and staging only) or an empty catalog (test).
func openStore(ctx context.Context, cfg config.Config, logger *slog.Logger) (store.Store, *pgxpool.Pool, func(), error) {
	if cfg.DatabaseURL != "" {
		pool, err := postgres.Connect(ctx, cfg.DatabaseURL)
		if err != nil {
			return nil, nil, nil, err
		}
		var st store.Store = postgres.New(pool)
		// Development and staging show drafts (imported research data) with
		// the «Yoxlanılır» badge; production serves published items only.
		preview := seed.Enabled(cfg.Env)
		if preview {
			st = store.WithPreview(st)
		}
		// Which database and how many «Nümunə» items: one line that tells
		// whether the API reads the database the tools write (EM 23.12).
		var dbName string
		_ = pool.QueryRow(ctx, "SELECT current_database()").Scan(&dbName)
		samples, _ := postgres.CountSamples(ctx, pool)
		logger.Info("content store", "kind", "postgres", "database", dbName, "sample_items", samples, "draft_preview", preview)
		if samples > 0 && cfg.Env != config.EnvDevelopment {
			logger.Warn("sample items in the database outside development: run api sample purge", "count", samples)
		}
		return st, pool, pool.Close, nil
	}
	// Built-in sample data only in development (EM 23.12): staging and
	// production serve the database or do not start.
	if cfg.Env == config.EnvTest {
		return memory.New(store.Dataset{}), nil, func() {}, nil
	}
	if cfg.Env != config.EnvDevelopment {
		return nil, nil, nil, fmt.Errorf("content store: DATABASE_URL (or DB_HOST and DB_APP_PASSWORD) is required when APP_ENV=%s", cfg.Env)
	}
	d, err := seed.Load()
	if err != nil {
		return nil, nil, nil, err
	}
	logger.Info("content store", "kind", "memory", "ashiqs", len(d.Ashiqs), "havas", len(d.Havas))
	return memory.New(d), nil, func() {}, nil
}

// openCMS returns the CMS when there is a database. Without AUTH_KEY the CMS
// stays off (development) or the API refuses to start (production).
func openCMS(cfg config.Config, pool *pgxpool.Pool, logger *slog.Logger) (*cms.Service, error) {
	if pool == nil {
		logger.Info("cms disabled: no database")
		return nil, nil
	}
	keys, err := auth.ParseKeys(cfg.AuthKey)
	if err != nil {
		if cfg.Env == config.EnvProduction {
			return nil, fmt.Errorf("cms: %w", err)
		}
		logger.Warn("cms disabled: AUTH_KEY is not set (run scripts/dev-env to create it)")
		return nil, nil
	}
	repo := postgres.NewCMS(pool)
	svc := cms.NewService(repo, repo, repo, keys, logger)
	// Local test users sign in only in development (EM 2026-12-22).
	svc.SetDemoLogin(cfg.Env == config.EnvDevelopment)
	// YouTube media: oEmbed metadata on save, availability checked daily.
	svc.SetYouTube(media.NewOEmbed())
	svc.SetPosterQueue(func(ctx context.Context, mediaID, videoID string) error {
		_, err := repo.Media().QueueYouTubePoster(ctx, mediaID, videoID)
		return err
	})
	svc.SetRightsQueue(func(ctx context.Context, mediaID string) error {
		_, err := repo.Media().QueueRights(ctx, mediaID, buckets(cfg))
		return err
	})
	if err := setMail(cfg, svc, logger); err != nil {
		return nil, err
	}
	svc.SetHistory(repo)
	svc.SetSEOStore(repo)
	svc.SetViews(repo)
	svc.SetTeamwork(repo)
	svc.SetTranslations(repo)
	svc.SetLibrary(repo)
	svc.SetSiteDocs(repo)
	svc.SetLineage(repo)
	svc.SetTeamStore(repo)
	svc.SetSettingsStore(repo)
	return svc, nil
}

// setMail turns letters on: SMTP or our Worker, as MAIL_DRIVER says, the log
// in development.
// Without either the sign-in page says whom to ask.
func setMail(cfg config.Config, svc *cms.Service, logger *slog.Logger) error {
	var m cms.Mailer
	switch {
	case cfg.MailDriver == config.MailWorker:
		key, err := mail.WorkerKey(cfg.MailHMAC)
		if err != nil {
			return err
		}
		m = mail.Worker{URL: cfg.MailWorkerURL, Key: key}
	case cfg.MailDriver == config.MailSMTP:
		m = mail.SMTP{Host: cfg.SMTPHost, Port: cfg.SMTPPort, User: cfg.SMTPUser, Pass: cfg.SMTPPass, From: cfg.MailFrom}
	case cfg.Env == config.EnvDevelopment:
		m = mail.Log{Logger: logger}
	default:
		logger.Info("letters are off: neither MAIL_DRIVER nor SMTP_HOST is set")
		return nil
	}
	svc.SetMail(m, cfg.BaseURL)
	return nil
}

// ownPage finds the head of a page the owner has built.
func ownPage(svc *cms.Service) func(context.Context, string) (string, string, error) {
	return func(ctx context.Context, slug string) (string, string, error) {
		p, err := svc.PublicPage(ctx, "page:s/"+slug)
		if err != nil {
			return "", "", err
		}
		d := ""
		if p.Description != nil {
			d = p.Description.AZ
		}
		return p.Title.AZ, d, nil
	}
}

// housekeeping ends expired sessions hourly and deletes form submissions
// past their retention daily. Logs only counts.
func housekeeping(ctx context.Context, svc *cms.Service, logger *slog.Logger) {
	tick := time.NewTicker(time.Hour)
	defer tick.Stop()
	runs := 0
	for {
		if n, err := svc.Sweep(ctx); err != nil {
			logger.Warn("session sweep failed", "err", err)
		} else if n > 0 {
			logger.Info("expired sessions removed", "count", n)
		}
		if runs%24 == 0 {
			if n, err := svc.CleanupSubmissions(ctx); err != nil {
				logger.Warn("submission cleanup failed", "err", err)
			} else if n > 0 {
				logger.Info("old submissions deleted", "count", n)
			}
		}
		if runs%24 == 0 {
			if n, err := svc.CleanupTrash(ctx); err != nil {
				logger.Warn("trash cleanup failed", "err", err)
			} else if n > 0 {
				logger.Info("old items removed from the trash", "count", n)
			}
		}
		// YouTube media availability, daily (EM 2026-12-22).
		if runs%24 == 0 {
			if broken, err := svc.CheckYouTube(ctx); err != nil {
				logger.Warn("youtube check failed", "err", err)
			} else if len(broken) > 0 {
				logger.Info("youtube videos unavailable", "count", len(broken))
			}
		}
		runs++
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
	}
}

// publishing sends out the planned items, every minute.
func publishing(ctx context.Context, svc *cms.Service, logger *slog.Logger) {
	tick := time.NewTicker(time.Minute)
	defer tick.Stop()
	for {
		if n, err := svc.PublishDue(ctx); err != nil {
			logger.Warn("planned publishing failed", "err", err)
		} else if n > 0 {
			logger.Info("planned items published", "count", n)
		}
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
	}
}

// cleanupCmd runs the retention cleanup once (also scheduled in serve).
func cleanupCmd(ctx context.Context, cfg config.Config, logger *slog.Logger) error {
	_, pool, closeStore, err := openStore(ctx, cfg, logger)
	if err != nil {
		return err
	}
	defer closeStore()
	svc, err := openCMS(cfg, pool, logger)
	if err != nil || svc == nil {
		return errors.Join(err, errors.New("cleanup: needs DATABASE_URL and AUTH_KEY"))
	}
	n, err := svc.CleanupSubmissions(ctx)
	if err != nil {
		return err
	}
	logger.Info("submission cleanup done", "deleted", n)
	return nil
}

// readiness checks the store and that MEDIA_DIR is writable.
func readiness(st store.Store, mediaDir string) func(context.Context) map[string]error {
	return func(ctx context.Context) map[string]error {
		return map[string]error{
			"store":     st.Ping(ctx),
			"media_dir": writable(mediaDir),
		}
	}
}

func writable(dir string) error {
	f, err := os.CreateTemp(dir, ".ready-*")
	if err != nil {
		return fmt.Errorf("media dir not writable: %w", err)
	}
	name := f.Name()
	return errors.Join(f.Close(), os.Remove(name))
}

func newLogger(format config.LogFormat) *slog.Logger {
	var h slog.Handler = slog.NewTextHandler(os.Stdout, nil)
	if format == config.LogJSON {
		h = slog.NewJSONHandler(os.Stdout, nil)
	}
	return slog.New(httpapi.WithRequestID(httpapi.WithRedaction(h)))
}
