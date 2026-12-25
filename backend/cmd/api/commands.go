package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
	"github.com/Ganjali717/aze-saz/backend/internal/research"
	"github.com/Ganjali717/aze-saz/backend/internal/seed"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
)

const usage = `usage:
  api                 serve the HTTP API (same as "api serve")
  api serve
  api start           production entrypoint: migrate up (if MIGRATE_DATABASE_URL), storage init
                      (if S3_ENDPOINT), then serve — the api image has no shell
  api health          exit 0 when the local API answers /api/v1/health (container healthcheck)
  api dev users       development only: create or refresh the test users demo-*@goyce.local
                      (one per role; DEV_DEMO_PASSWORD, DEV_DEMO_TOTP_SECRET from .env)
  api dev totp --email demo-admin@goyce.local
                      development only: the current 6-digit code of a test user
  api dev creds       development only: the test users and where their password is
  api migrate up      apply all pending migrations   (MIGRATE_DATABASE_URL, role goyce_migrator)
  api migrate down    roll back the last migration
  api migrate status  print the schema version
  api seed            load the sample data            (DATABASE_URL; development only)
  api import DIR...   import research packages as drafts (DATABASE_URL; development and staging only),
                      e.g. api import research/wiki-goyce-ashiqs/data research/goyce-elmi-irs/data;
                      research/media/*.json next to them (YouTube cards) are imported too
  api sample purge    remove the synthetic «Nümunə» items (is_sample), their relations, history and media
                      objects; never in production (DATABASE_URL; S3_* when media exist)
  api sample check    exit 1 when «Nümunə» items exist outside development (deploy smoke test)
  api reference sync  add missing reference lists (genres, media/publication types…); every environment,
                      after migrate; never renames or deletes (DATABASE_URL)
  api user create --email EMAIL --role super_admin
                      create a CMS editor (DATABASE_URL, AUTH_KEY); see "api user" for more
  api cleanup         delete form submissions older than 12 months
  api storage init    development: create the buckets and CORS; staging/production: check them only
  api media ingest --file F --slug S --title T [--rights open] [--license …] [--author …] [--source-url …]
                      queue a file for the media pipeline as a media item
  api media demo      queue the demo media (Commons files + generated «Nümunə» samples; dev only)
  api media research  mirror the licensed research pictures into the public bucket and queue the
                      Commons recordings as drafts and missing YouTube covers (development and staging; idempotent; needs ffmpeg:
                      run it in media-worker); exit 1 when anything failed
  api media worker [--drain]
                      transcode queued media, one job at a time (serve does it unless MEDIA_WORKER=off);
                      --drain exits when the queue is empty`

// migrateCmd runs goose migrations as the schema owner. It logs only
// versions: never the DSN.
func migrateCmd(ctx context.Context, cfg config.Config, logger *slog.Logger, args []string) error {
	if len(args) != 1 {
		return errors.New(usage)
	}
	if cfg.MigrateDatabaseURL == "" {
		return errors.New("migrate: MIGRATE_DATABASE_URL is not set")
	}
	switch args[0] {
	case "status":
		cur, latest, err := postgres.Version(ctx, cfg.MigrateDatabaseURL)
		if err != nil {
			return fmt.Errorf("migrate status: %w", err)
		}
		logger.Info("schema version", "current", cur, "latest", latest, "pending", latest > cur)
		return nil
	case "up", "down":
		res, err := postgres.Migrate(ctx, cfg.MigrateDatabaseURL, args[0])
		if err != nil {
			return fmt.Errorf("migrate %s: %w", args[0], err)
		}
		logger.Info("migrations done", "direction", args[0], "from", res.From, "to", res.To, "applied", len(res.Applied))
		return nil
	default:
		return errors.New(usage)
	}
}

// seedCmd upserts the embedded sample data into PostgreSQL. Development
// only: staging shows real research data, never «Nümunə». Logs only counts.
func seedCmd(ctx context.Context, cfg config.Config, logger *slog.Logger) error {
	if !seed.SampleAllowed(cfg.Env) {
		return fmt.Errorf("seed: sample data is not loaded when APP_ENV=%s", cfg.Env)
	}
	if cfg.DatabaseURL == "" {
		return errors.New("seed: DATABASE_URL is not set")
	}
	d, err := seed.Load()
	if err != nil {
		return err
	}
	pool, err := postgres.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	stats, err := postgres.Load(ctx, pool, d)
	if err != nil {
		return fmt.Errorf("seed: %w", err)
	}
	logger.Info("sample data loaded", "items", stats.Items, "fields", stats.Fields, "relations", stats.Relations, "taxonomies", stats.Taxonomies)
	return nil
}

// importCmd upserts research packages (research/*/data) as drafts. Like
// seed it runs only in development and staging and logs only counts.
func importCmd(ctx context.Context, cfg config.Config, logger *slog.Logger, dirs []string) error {
	if len(dirs) == 0 {
		return errors.New(usage)
	}
	if !seed.Enabled(cfg.Env) {
		return fmt.Errorf("import: research packages are not imported when APP_ENV=%s", cfg.Env)
	}
	if cfg.DatabaseURL == "" {
		return errors.New("import: DATABASE_URL is not set")
	}
	dirs, mediaDirs := research.MediaDirs(dirs)
	var manifests []research.MediaManifest
	for _, md := range mediaDirs {
		ms, err := research.ReadMediaManifests(md)
		if err != nil {
			return fmt.Errorf("import: media manifest: %w", err)
		}
		manifests = append(manifests, ms...)
	}
	items := 0
	for _, m := range manifests {
		items += len(m.Items)
	}
	// Always said, so a missing manifest is visible in the deploy log.
	logger.Info("media manifests found", "dirs", len(mediaDirs), "files", len(manifests), "entries", items)
	d, rep, err := research.Read(time.Now(), dirs...)
	if err != nil {
		return fmt.Errorf("import: %w", err)
	}
	pool, err := postgres.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	if err := research.Reconcile(ctx, &d, &rep, postgres.Lookup{Pool: pool}); err != nil {
		return fmt.Errorf("import: %w", err)
	}
	// Pictures already mirrored into our bucket (api media research) keep
	// that address: research still names the Commons original.
	if err := keepMirroredImages(ctx, pool, &d); err != nil {
		return fmt.Errorf("import: %w", err)
	}
	// People's work wins (EM 22.12): edited or deleted items are left out.
	kept, err := research.KeepEditorChanges(ctx, &d, postgres.Lookup{Pool: pool})
	if err != nil {
		return fmt.Errorf("import: %w", err)
	}
	stats, err := postgres.Import(ctx, pool, d)
	if err != nil {
		return fmt.Errorf("import: %w", err)
	}
	hidden, err := postgres.Lookup{Pool: pool}.HidePoems(ctx, rep.NotPoems)
	if err != nil {
		return fmt.Errorf("import: headings: %w", err)
	}
	for _, k := range kept {
		logger.Info("research item kept as the editors left it", "item", k.String())
	}
	args := []any{"packages", strings.Join(rep.Packages, ","), "items", stats.Items, "fields", stats.Fields, "relations", stats.Relations}
	for _, k := range slices.Sorted(maps.Keys(rep.Imported)) {
		args = append(args, string(k), rep.Imported[k])
	}
	args = append(args, "kept_editor_changes", len(kept))
	logger.Info("research imported (new items as drafts)", args...)
	logger.Info("research left out",
		"candidates", rep.SkippedCandidates, "duplicate_publications", rep.SkippedDuplicates,
		"same_as_duplicates", rep.SameAsDuplicates, "untitled_publications", rep.SkippedUntitled,
		"unusable_images", rep.SkippedImages, "invalid_relations", rep.SkippedRelations,
		"relations_to_candidates", rep.CandidateRelations, "relations_missing_ends", rep.MissingRelationEnds,
		"dropped_source_ids", rep.DroppedSourceIDs, "unknown_genres", rep.UnknownGenres,
		"pub_types_to_diger", rep.UnknownPubTypes, "renamed_slugs", rep.RenamedSlugs,
		"headings_not_poems", len(rep.NotPoems), "headings_hidden", hidden)
	// Links the biographies speak of wait for the editors; nothing is live.
	found, err := cms.SuggestLineage(ctx, postgres.NewCMS(pool), "import", time.Now())
	if err != nil {
		return fmt.Errorf("import: lineage: %w", err)
	}
	logger.Info("lineage links suggested to the editors", "links", found)
	if len(manifests) == 0 {
		return nil
	}
	// After the packages: the cards link to the ashiqs and havas just stored.
	md, mrep, err := research.YouTubeCards(ctx, time.Now(), manifests, postgres.Lookup{Pool: pool}, media.NewOEmbed())
	if err != nil {
		return fmt.Errorf("import: media: %w", err)
	}
	// A card an editor deleted (trash) is not created again.
	if _, err := research.KeepEditorChanges(ctx, &md, postgres.Lookup{Pool: pool}); err != nil {
		return fmt.Errorf("import: media: %w", err)
	}
	if len(md.Media) > 0 {
		if _, err := postgres.Import(ctx, pool, md); err != nil {
			return fmt.Errorf("import: media: %w", err)
		}
	}
	posters, _ := queuePosters(ctx, postgres.NewCMS(pool).Media(), md.Media, logger)
	for _, why := range mrep.RefusedWhy {
		logger.Warn("media manifest entry refused", "entry", why)
	}
	logger.Info("media manifest imported as drafts", "youtube_created", mrep.Created, "already_stored", mrep.Existing,
		"refused", mrep.Refused, "files_waiting_for_pipeline", mrep.Pending, "relations", mrep.Relations,
		"unresolved_links", mrep.Unresolved, "without_channel", mrep.NoChannel, "covers_queued", posters)
	return nil
}

// referenceSync adds the system reference terms that are missing. Unlike
// seed it runs in every environment (EM 22.12); it never renames, reorders
// or deletes, so editors' changes stay.
func referenceSync(ctx context.Context, cfg config.Config, logger *slog.Logger) error {
	if cfg.DatabaseURL == "" {
		return errors.New("reference sync: DATABASE_URL is not set")
	}
	terms, err := seed.Reference()
	if err != nil {
		return fmt.Errorf("reference sync: %w", err)
	}
	pool, err := postgres.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	added, err := postgres.SyncReference(ctx, pool, terms)
	if err != nil {
		return fmt.Errorf("reference sync: %w", err)
	}
	items, err := seed.Items()
	if err != nil {
		return fmt.Errorf("reference sync: %w", err)
	}
	records, err := postgres.SyncItems(ctx, pool, items)
	if err != nil {
		return fmt.Errorf("reference sync: %w", err)
	}
	logger.Info("reference lists synced", "terms", len(terms), "added", added, "records", records)
	return nil
}

// keepMirroredImages leaves the address of our own copy on a picture that
// research names by its Commons address. It asks nothing of the environment:
// the import container of staging has no MEDIA_PUBLIC_BASE, and every deploy
// put the Commons addresses back, which the CSP refuses (QA #220).
func keepMirroredImages(ctx context.Context, pool *pgxpool.Pool, d *store.Dataset) error {
	if len(d.Images) == 0 {
		return nil
	}
	ids := make([]string, len(d.Images))
	for i, im := range d.Images {
		ids[i] = im.ID
	}
	stored, err := postgres.New(pool).Images().ByIDs(ctx, ids, store.AllStates)
	if err != nil {
		return err
	}
	url := map[string]string{}
	for _, im := range stored {
		if strings.Contains(im.URL, "/"+researchImagePrefix) && !commonsHost(im.URL) {
			url[im.ID] = im.URL
		}
	}
	for i := range d.Images {
		if u, ok := url[d.Images[i].ID]; ok {
			d.Images[i].URL = u
		}
	}
	return nil
}

// samplePurge removes the synthetic «Nümunə» items left by early staging
// deploys (EM 23.12). Refused in production; only rows marked is_sample go.
func samplePurge(ctx context.Context, cfg config.Config, logger *slog.Logger) error {
	if cfg.Env == config.EnvProduction {
		return fmt.Errorf("sample purge: not run when APP_ENV=%s", cfg.Env)
	}
	if cfg.DatabaseURL == "" {
		return errors.New("sample purge: DATABASE_URL is not set")
	}
	pool, err := postgres.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	var del func(context.Context, string, string) error
	if cfg.S3Endpoint != "" {
		st, err := storage.NewS3(storage.Config{Endpoint: cfg.S3Endpoint, Region: cfg.S3Region, AccessKey: cfg.S3AccessKey, SecretKey: cfg.S3SecretKey})
		if err != nil {
			return err
		}
		del = st.Delete
	}
	rep, err := postgres.PurgeSamples(ctx, pool, del)
	if err != nil {
		return fmt.Errorf("sample purge: %w", err)
	}
	logger.Info("sample data purged", "items", rep.Items, "versions", rep.Versions, "trash", rep.Trash,
		"objects_deleted", rep.Objects, "object_errors", rep.ObjectErrors, "storage", del != nil)
	if rep.ObjectErrors > 0 {
		return fmt.Errorf("sample purge: %d media objects not deleted", rep.ObjectErrors)
	}
	return nil
}

// sampleCheck fails when synthetic items exist outside development: the
// staging contract is 0 (EM 23.12), for the deploy smoke test.
func sampleCheck(ctx context.Context, cfg config.Config, logger *slog.Logger) error {
	if cfg.DatabaseURL == "" {
		return errors.New("sample check: DATABASE_URL is not set")
	}
	pool, err := postgres.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	n, err := postgres.CountSamples(ctx, pool)
	if err != nil {
		return err
	}
	var dbName string
	_ = pool.QueryRow(ctx, "SELECT current_database()").Scan(&dbName)
	logger.Info("sample items", "count", n, "database", dbName, "env", string(cfg.Env))
	// What the API serves: the store opened exactly as `api serve` opens it
	// (same environment, same code path), every public list read.
	st, _, closeStore, err := openStore(ctx, cfg, logger)
	if err != nil {
		return err
	}
	defer closeStore()
	served, err := servedSamples(ctx, st)
	if err != nil {
		return fmt.Errorf("sample check: %w", err)
	}
	logger.Info("sample items served by the API", "count", len(served), "items", strings.Join(served, ","))
	if len(served) > 0 && cfg.Env != config.EnvDevelopment {
		return fmt.Errorf("sample check: the API serves %d «Nümunə» items with APP_ENV=%s", len(served), cfg.Env)
	}
	return nil
}

// servedSamples returns kind/id of every isSample item the store serves to
// the public (drafts included where the API previews them).
func servedSamples(ctx context.Context, st store.Store) ([]string, error) {
	var out []string
	var err error
	scan := func(kind string, items []domain.Editorial, ids []string) {
		for i, e := range items {
			if e.IsSample {
				out = append(out, kind+"/"+ids[i])
			}
		}
	}
	list := func(kind string, n int, get func(int) (domain.Editorial, string)) {
		eds, ids := make([]domain.Editorial, n), make([]string, n)
		for i := 0; i < n; i++ {
			eds[i], ids[i] = get(i)
		}
		scan(kind, eds, ids)
	}
	q := store.Query{}
	if p, e := st.Ashiqs().List(ctx, q); e == nil {
		list("ashiq", len(p.Items), func(i int) (domain.Editorial, string) { return p.Items[i].Editorial, p.Items[i].ID })
	} else {
		err = e
	}
	if p, e := st.Havas().List(ctx, q); e == nil {
		list("hava", len(p.Items), func(i int) (domain.Editorial, string) { return p.Items[i].Editorial, p.Items[i].ID })
	} else {
		err = e
	}
	if p, e := st.Poems().List(ctx, q); e == nil {
		list("poem", len(p.Items), func(i int) (domain.Editorial, string) { return p.Items[i].Editorial, p.Items[i].ID })
	} else {
		err = e
	}
	if p, e := st.Media().List(ctx, q); e == nil {
		list("media", len(p.Items), func(i int) (domain.Editorial, string) { return p.Items[i].Editorial, p.Items[i].ID })
	} else {
		err = e
	}
	if p, e := st.Publications().List(ctx, q); e == nil {
		list("publication", len(p.Items), func(i int) (domain.Editorial, string) { return p.Items[i].Editorial, p.Items[i].ID })
	} else {
		err = e
	}
	if p, e := st.Instruments().List(ctx, q); e == nil {
		list("instrument", len(p.Items), func(i int) (domain.Editorial, string) { return p.Items[i].Editorial, p.Items[i].ID })
	} else {
		err = e
	}
	if p, e := st.News().List(ctx, q); e == nil {
		list("news", len(p.Items), func(i int) (domain.Editorial, string) { return p.Items[i].Editorial, p.Items[i].ID })
	} else {
		err = e
	}
	if p, e := st.Pages().List(ctx, q); e == nil {
		list("page", len(p.Items), func(i int) (domain.Editorial, string) { return p.Items[i].Editorial, p.Items[i].ID })
	} else {
		err = e
	}
	if p, e := st.Places().List(ctx, q); e == nil {
		list("place", len(p.Items), func(i int) (domain.Editorial, string) { return p.Items[i].Editorial, p.Items[i].ID })
	} else {
		err = e
	}
	return out, err
}
