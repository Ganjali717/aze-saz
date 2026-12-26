package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/research"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/derive"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres/db"
)

// LoadStats reports what Load wrote; only counts, safe to log.
type LoadStats struct {
	Items, Fields, Relations, Taxonomies int
}

// Load upserts a complete dataset in one transaction: the items index with
// derived values, the typed rows, item_fields (rewritten per item), relations,
// taxonomies and the featured slots. Running it again changes nothing.
func Load(ctx context.Context, pool *pgxpool.Pool, d store.Dataset) (LoadStats, error) {
	return load(ctx, pool, d, true)
}

// Import upserts the items and relations of a partial dataset (research
// packages, M1.6) in one transaction. Unlike Load it leaves the featured
// slots alone, and slugs of existing items are kept so public URLs do not
// change when a package renames an item.
func Import(ctx context.Context, pool *pgxpool.Pool, d store.Dataset) (LoadStats, error) {
	return load(ctx, pool, d, false)
}

// Lookup answers the importer's questions about stored items
// (research.Lookup).
type Lookup struct{ Pool *pgxpool.Pool }

func (l Lookup) ExistingSlugs(ctx context.Context, kind domain.Kind, ids []string) (map[string]string, error) {
	return ExistingSlugs(ctx, l.Pool, kind, ids)
}

func (l Lookup) SlugOwners(ctx context.Context, kind domain.Kind, slugs []string) (map[string]string, error) {
	return SlugOwners(ctx, l.Pool, kind, slugs)
}

func (l Lookup) ExistingRefs(ctx context.Context, refs []domain.Ref) (map[domain.Ref]bool, error) {
	return ExistingRefs(ctx, l.Pool, refs)
}

// ExistingSlugs returns the slugs of the items of kind among ids that are
// already stored, keyed by id.
func ExistingSlugs(ctx context.Context, pool *pgxpool.Pool, kind domain.Kind, ids []string) (map[string]string, error) {
	rows, err := db.New(pool).ItemSlugs(ctx, db.ItemSlugsParams{Kind: string(kind), Ids: ids})
	if err != nil {
		return nil, err
	}
	out := make(map[string]string, len(rows))
	for _, r := range rows {
		out[r.ID] = r.Slug
	}
	return out, nil
}

// SlugOwners returns the ids owning the given slugs of kind, keyed by slug
// as stored (slugs compare case-insensitively).
func SlugOwners(ctx context.Context, pool *pgxpool.Pool, kind domain.Kind, slugs []string) (map[string]string, error) {
	rows, err := db.New(pool).SlugOwners(ctx, db.SlugOwnersParams{Kind: string(kind), Slugs: slugs})
	if err != nil {
		return nil, err
	}
	out := make(map[string]string, len(rows))
	for _, r := range rows {
		out[strings.ToLower(r.Slug)] = r.ID
	}
	return out, nil
}

// ExistingRefs returns the stored (kind, id) pairs among refs; the importer
// drops relations whose ends do not exist.
func ExistingRefs(ctx context.Context, pool *pgxpool.Pool, refs []domain.Ref) (map[domain.Ref]bool, error) {
	keys := make([]string, len(refs))
	for i, r := range refs {
		keys[i] = string(r.Kind) + "/" + r.ID
	}
	rows, err := db.New(pool).ExistingRefs(ctx, keys)
	if err != nil {
		return nil, err
	}
	out := make(map[domain.Ref]bool, len(rows))
	for _, r := range rows {
		out[domain.Ref{Kind: domain.Kind(r.Kind), ID: r.ID}] = true
	}
	return out, nil
}

func load(ctx context.Context, pool *pgxpool.Pool, d store.Dataset, featured bool) (LoadStats, error) {
	return loadTx(ctx, pool, d, featured, false, nil)
}

// errDry rolls a checking load back.
var errDry = errors.New("postgres: dry run")

// loadTx writes d in one transaction. dry takes everything back at the end:
// the database's own checks ran, nothing is stored.
func loadTx(ctx context.Context, pool *pgxpool.Pool, d store.Dataset, featured, dry bool, first func(*db.Queries) error) (LoadStats, error) {
	var stats LoadStats
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		q := db.New(tx)
		if first != nil {
			if err := first(q); err != nil {
				return err
			}
		}
		for _, t := range d.Taxonomies {
			if err := q.UpsertTaxonomy(ctx, db.UpsertTaxonomyParams{
				Kind: string(t.Kind), Slug: t.Slug, LabelAz: t.Label.AZ, LabelEn: t.Label.EN, LabelRu: t.Label.RU,
				TermOrder: clampInt32(t.Order), IsOther: t.IsOther,
			}); err != nil {
				return fmt.Errorf("taxonomy %s/%s: %w", t.Kind, t.Slug, err)
			}
			stats.Taxonomies++
		}
		// The index rows come first: typed rows and relations reference them.
		for _, r := range derive.All(d) {
			n, err := writeIndex(ctx, q, r)
			if err != nil {
				return fmt.Errorf("%s %s: %w", r.Kind, r.ID, err)
			}
			stats.Items++
			stats.Fields += n
		}
		if err := writeTyped(ctx, q, d); err != nil {
			return err
		}
		for _, r := range d.Relations {
			if err := q.UpsertRelation(ctx, db.UpsertRelationParams{
				ID: r.ID, Type: string(r.Type), FromKind: string(r.From.Kind), FromID: r.From.ID,
				ToKind: string(r.To.Kind), ToID: r.To.ID, SourceID: r.SourceID, Status: string(r.Status), Note: r.Note, Page: r.Page, Years: r.Years,
			}); err != nil {
				return fmt.Errorf("relation %s: %w", r.ID, err)
			}
			stats.Relations++
		}
		if dry {
			return errDry
		}
		if !featured {
			return nil
		}
		f := db.UpsertFeaturedParams{AshiqIds: nonNil(d.Featured.AshiqIDs), HavaIds: nonNil(d.Featured.HavaIDs)}
		if w := d.Featured.HavaOfWeek; w != nil {
			f.HavaOfWeekID, f.HavaOfWeekFrom, f.HavaOfWeekTo = &w.HavaID, w.From, w.To
		}
		return q.UpsertFeatured(ctx, f)
	})
	if dry && errors.Is(err, errDry) {
		err = nil
	}
	return stats, err
}

// writeIndex upserts the items row of r and rewrites its item_fields in the
// caller's transaction, so the derived values never disagree with the item.
func writeIndex(ctx context.Context, q *db.Queries, r derive.Row) (int, error) {
	e := r.Editorial
	if err := q.UpsertItem(ctx, db.UpsertItemParams{
		Kind: string(r.Kind), ID: r.ID, Slug: r.Slug, Workflow: string(e.Workflow),
		SourceStatus: string(e.SourceStatus), Rights: string(e.Rights), SourceIds: nonNil(e.SourceIDs), UnknownFields: nonNil(e.Unknown), Rich: richJSON(e.Rich), Image: imageJSON(e.Image),
		EditorNote: e.EditorNote, IsSample: e.IsSample, UpdatedAt: e.UpdatedAt,
		SortKey: r.SortKey, SearchNorm: r.SearchNorm, NoText: r.NoText,
	}); err != nil {
		return 0, err
	}
	if err := q.DeleteItemFields(ctx, db.DeleteItemFieldsParams{Kind: string(r.Kind), ItemID: r.ID}); err != nil {
		return 0, err
	}
	n := 0
	for field, values := range r.Fields {
		for _, v := range values {
			if err := q.InsertItemField(ctx, db.InsertItemFieldParams{Kind: string(r.Kind), ItemID: r.ID, Field: field, Value: v}); err != nil {
				return 0, err
			}
			n++
		}
	}
	return n, nil
}

// Delete removes one item. The foreign keys cascade to its typed row, its
// item_fields and its relations in the same statement.
func (s *Store) Delete(ctx context.Context, kind domain.Kind, id string) error {
	n, err := s.q.DeleteItem(ctx, db.DeleteItemParams{Kind: string(kind), ID: id})
	if err != nil {
		return err
	}
	if n == 0 {
		return store.ErrNotFound
	}
	return nil
}

func nonNil[T any](s []T) []T {
	if s == nil {
		return []T{}
	}
	return s
}

func writeTyped(ctx context.Context, q *db.Queries, d store.Dataset) error {
	var errs []error
	check := func(what, id string, err error) {
		if err != nil {
			errs = append(errs, fmt.Errorf("%s %s: %w", what, id, err))
		}
	}
	for _, p := range d.Places {
		check("place", p.ID, q.UpsertPlace(ctx, db.UpsertPlaceParams{
			ID: p.ID, Name: p.Name, HistoricalName: p.HistName, ModernName: p.ModernName, Level: string(p.Level),
			ParentID: p.ParentID, MapX: p.MapX, MapY: p.MapY, AltNames: nonNil(p.AltNames), Lat: p.Lat, Lon: p.Lon,
		}))
	}
	for _, a := range d.Ashiqs {
		check("ashiq", a.ID, q.UpsertAshiq(ctx, db.UpsertAshiqParams{
			ID: a.ID, DisplayName: a.DisplayName, Name: a.Name, Letter: a.Letter, AltNames: nonNil(a.AltNames),
			Role: string(a.Role), Period: a.Period, PlaceID: a.PlaceID, Genres: nonNil(a.Genres), Glyph: a.Glyph,
			BirthYear: toInt32(a.BirthYear), DeathYear: toInt32(a.DeathYear), Bio: a.Bio, Portrait: a.Portrait,
		}))
	}
	for _, h := range d.Havas {
		check("hava", h.ID, q.UpsertHava(ctx, db.UpsertHavaParams{
			ID: h.ID, Name: h.Name, AltNames: nonNil(h.AltNames), HavaGroup: h.Group, Features: featureStrings(h.Features),
			DurationSec: toInt32(h.DurationSec), Mode: h.Mode, Meter: h.Meter, Origin: h.Origin, Description: h.Description,
			Tuning: h.Tuning, PoemForm: h.PoemForm, Region: h.Region,
		}))
	}
	for _, p := range d.Poems {
		body, err := json.Marshal(p.Text)
		check("poem", p.ID, err)
		check("poem", p.ID, q.UpsertPoem(ctx, db.UpsertPoemParams{
			ID: p.ID, Title: p.Title, Genre: p.Genre, Topic: p.Topic, IsEpic: p.IsEpic,
			Chapters: nonNil(p.Chapters), Body: body,
		}))
	}
	for _, p := range d.Publications {
		meta, err := json.Marshal(nonNilMap(p.Meta))
		check("publication", p.ID, err)
		check("publication", p.ID, q.UpsertPublication(ctx, db.UpsertPublicationParams{
			ID: p.ID, Title: p.Title, PubType: p.Type, Authors: nonNil(p.Authors), Year: toInt32(p.Year),
			Field: p.Field, Abstract: p.Abstract, Meta: meta, PdfMediaID: p.PDFMediaID,
		}))
	}
	for _, m := range d.Media {
		var yt []byte
		if m.YouTube != nil {
			var err error
			if yt, err = json.Marshal(m.YouTube); err != nil {
				return fmt.Errorf("media %s: youtube: %w", m.ID, err)
			}
		}
		check("media", m.ID, q.UpsertMediaAsset(ctx, db.UpsertMediaAssetParams{
			Youtube: yt,
			ID:      m.ID, Title: m.Title, MediaType: m.Type, MediaKind: string(m.Kind), DurationSec: toInt32(m.DurationSec),
			RecordedAt: m.RecordedAt, Transcript: m.Transcript,
			License: m.License, LicenseUrl: m.LicenseURL, Author: m.Author, SourceUrl: m.SourceURL,
		}))
	}
	for _, n := range d.Notations {
		check("notation", n.ID, q.UpsertNotation(ctx, db.UpsertNotationParams{ID: n.ID, Title: n.Title, HavaID: n.HavaID, Note: n.Note}))
	}
	for _, a := range d.Archive {
		check("archive", a.ID, q.UpsertArchiveItem(ctx, db.UpsertArchiveItemParams{
			ID: a.ID, Title: a.Title, ArchiveType: a.Type, Glyph: a.Glyph, Description: a.Description, ItemDate: a.Date,
		}))
	}
	for _, l := range d.Lessons {
		check("lesson", l.ID, q.UpsertLesson(ctx, db.UpsertLessonParams{
			ID: l.ID, Title: l.Title, Category: l.Category, Level: l.Level, Steps: nonNil(l.Steps),
		}))
	}
	for _, n := range d.News {
		check("news", n.ID, q.UpsertNews(ctx, db.UpsertNewsParams{
			ID: n.ID, Title: n.Title, Category: n.Category, NewsDate: n.Date, Lead: n.Lead, Body: n.Body,
		}))
	}
	for _, p := range d.Pages {
		facts, err := json.Marshal(nonNil(p.Facts))
		check("page", p.ID, err)
		lists, err := json.Marshal(nonNil(p.Lists))
		check("page", p.ID, err)
		check("page", p.ID, q.UpsertPage(ctx, db.UpsertPageParams{
			ID: p.ID, Section: string(p.Section), Title: p.Title, PageOrder: clampInt32(p.Order), Lead: p.Lead, Body: p.Body,
			Facts: facts, Lists: lists,
		}))
	}
	for _, im := range d.Images {
		check("image", im.ID, q.UpsertImage(ctx, db.UpsertImageParams{
			ID: im.ID, Title: im.Title, File: im.File, Url: im.URL, PageUrl: im.PageURL, Author: im.Author,
			Licenses: nonNil(im.Licenses), Taken: im.Taken, Subject: im.Subject,
		}))
	}
	for _, s := range d.Sources {
		check("source", s.ID, q.UpsertSource(ctx, db.UpsertSourceParams{
			ID: s.ID, Title: s.Title, SourceType: s.Type, Citation: s.Citation, Url: s.URL,
		}))
	}
	for _, g := range d.Glossary {
		check("glossary", g.ID, q.UpsertGlossaryTerm(ctx, db.UpsertGlossaryTermParams{ID: g.ID, Term: g.Term, Definition: g.Definition}))
	}
	for _, i := range d.Instruments {
		parts, err := json.Marshal(nonNil(i.Parts))
		check("instrument", i.ID, err)
		check("instrument", i.ID, q.UpsertInstrument(ctx, db.UpsertInstrumentParams{
			ID: i.ID, Name: i.Name, AltNames: nonNil(i.AltNames), Summary: i.Summary, Description: i.Description, History: i.History, Tradition: i.Tradition,
			NumStrings: toInt32(i.Strings), NumFrets: toInt32(i.Frets), Parts: parts, Images: nonNil(i.Images),
		}))
	}
	if len(errs) > 0 {
		return errs[0]
	}
	return nil
}

func nonNilMap(m map[string]any) map[string]any {
	if m == nil {
		return map[string]any{}
	}
	return m
}

// clampInt32 narrows an order number to the int4 column, saturating instead
// of wrapping around.
func clampInt32(v int) int32 {
	switch {
	case v > math.MaxInt32:
		return math.MaxInt32
	case v < math.MinInt32:
		return math.MinInt32
	default:
		return int32(v)
	}
}

// MediaByYouTube returns the stored media items that play the given YouTube
// videos, keyed by video ID (the research import is idempotent by it).
func MediaByYouTube(ctx context.Context, pool *pgxpool.Pool, ids []string) (map[string]string, error) {
	rows, err := db.New(pool).MediaByYouTube(ctx, ids)
	if err != nil {
		return nil, err
	}
	out := map[string]string{}
	for _, r := range rows {
		out[r.YoutubeID] = r.ID
	}
	return out, nil
}

func (l Lookup) MediaByYouTube(ctx context.Context, ids []string) (map[string]string, error) {
	return MediaByYouTube(ctx, l.Pool, ids)
}

// HavasByName maps each folded name (search.Fold) among names to the havas
// called so, by name or alternative name.
func (l Lookup) HavasByName(ctx context.Context, names []string) (map[string][]string, error) {
	out := map[string][]string{}
	if len(names) == 0 {
		return out, nil
	}
	want := map[string]bool{}
	for _, n := range names {
		want[n] = true
	}
	rows, err := db.New(l.Pool).HavaNames(ctx)
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		seen := map[string]bool{}
		for _, n := range append([]string{r.Name}, r.AltNames...) {
			if f := search.Fold(n); want[f] && !seen[f] {
				seen[f] = true
				out[f] = append(out[f], r.ID)
			}
		}
	}
	return out, nil
}

// SyncReference adds the reference terms that are missing and changes
// nothing else. It returns how many were added.
func SyncReference(ctx context.Context, pool *pgxpool.Pool, terms []domain.Taxonomy) (int, error) {
	added := 0
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		q := db.New(tx)
		for _, t := range terms {
			n, err := q.InsertTaxonomyIfMissing(ctx, db.InsertTaxonomyIfMissingParams{
				Kind: string(t.Kind), Slug: t.Slug, LabelAz: t.Label.AZ, LabelEn: t.Label.EN, LabelRu: t.Label.RU,
				TermOrder: clampInt32(t.Order), IsOther: t.IsOther,
			})
			if err != nil {
				return fmt.Errorf("taxonomy %s/%s: %w", t.Kind, t.Slug, err)
			}
			added += int(n)
		}
		return nil
	})
	return added, err
}

// SyncItems adds the real records of seed.Items that were never here. One
// that is stored in any state, in the trash or deleted for good stays as the
// editors left it. It returns how many instruments were added.
func SyncItems(ctx context.Context, pool *pgxpool.Pool, d store.Dataset) (int, error) {
	q := db.New(pool)
	settled := func(kind domain.Kind, ids, slugs []string) (map[string]bool, error) {
		rows, err := q.SettledItems(ctx, db.SettledItemsParams{Kind: string(kind), Ids: ids, Slugs: slugs})
		out := map[string]bool{}
		for _, id := range rows {
			out[id] = true
		}
		return out, err
	}
	var ids, slugs []string
	for _, i := range d.Instruments {
		ids, slugs = append(ids, i.ID), append(slugs, i.Slug)
	}
	gone, err := settled(domain.KindInstrument, ids, slugs)
	if err != nil {
		return 0, err
	}
	var add store.Dataset
	cited := map[string]bool{}
	for _, i := range d.Instruments {
		if !gone[i.ID] {
			add.Instruments = append(add.Instruments, i)
			for _, s := range i.SourceIDs {
				cited[s] = true
			}
		}
	}
	if len(add.Instruments) == 0 {
		return 0, nil
	}
	ids = ids[:0]
	for _, s := range d.Sources {
		ids = append(ids, s.ID)
	}
	if gone, err = settled(domain.KindSource, ids, ids); err != nil {
		return 0, err
	}
	for _, s := range d.Sources {
		if cited[s.ID] && !gone[s.ID] {
			add.Sources = append(add.Sources, s)
		}
	}
	_, err = load(ctx, pool, add, false)
	return len(add.Instruments), err
}

// HidePoems archives imported poems that turned out to be none. What an
// editor changed, deleted or published stays as it is.
func (l Lookup) HidePoems(ctx context.Context, ids []string) (int, error) {
	refs := make([]domain.Ref, len(ids))
	for i, id := range ids {
		refs[i] = domain.Ref{Kind: domain.KindPoem, ID: id}
	}
	states, err := l.ItemStates(ctx, refs)
	if err != nil {
		return 0, err
	}
	n := 0
	for r, st := range states {
		if st.Edited || st.Trashed || st.Workflow != domain.WfDraft {
			continue
		}
		if err := NewCMS(l.Pool).SetWorkflow(ctx, r.Kind, r.ID, domain.WfArchived, time.Now()); err != nil {
			return n, err
		}
		n++
	}
	return n, nil
}

// ItemStates tells the research import which items people have touched
// (research.StateLookup).
func (l Lookup) ItemStates(ctx context.Context, refs []domain.Ref) (map[domain.Ref]research.ItemState, error) {
	ks, ids := make([]string, len(refs)), make([]string, len(refs))
	for i, r := range refs {
		ks[i], ids[i] = string(r.Kind), r.ID
	}
	rows, err := db.New(l.Pool).ItemStates(ctx, db.ItemStatesParams{Kinds: ks, Ids: ids})
	if err != nil {
		return nil, err
	}
	out := make(map[domain.Ref]research.ItemState, len(rows))
	for _, r := range rows {
		st := research.ItemState{Edited: r.Edited, Trashed: r.Trashed}
		if r.Workflow != nil {
			st.Workflow = domain.Workflow(*r.Workflow)
		}
		out[domain.Ref{Kind: domain.Kind(r.Kind), ID: r.ID}] = st
	}
	return out, nil
}

// StoredJSON returns stored items as their JSON, for the import report.
func (l Lookup) StoredJSON(ctx context.Context, kind domain.Kind, ids []string) (map[string]json.RawMessage, error) {
	out := map[string]json.RawMessage{}
	k, ok := kinds[kind]
	if !ok {
		return out, nil // not editable in the CMS (images)
	}
	s := New(l.Pool)
	for _, id := range ids {
		x, _, _, err := k.get(ctx, s, id)
		if err != nil {
			continue // gone meanwhile: nothing to compare
		}
		raw, err := json.Marshal(x)
		if err != nil {
			return nil, err
		}
		out[id] = raw
	}
	return out, nil
}

// SampleReport counts what PurgeSamples removed.
type SampleReport struct {
	Items, Versions, Trash, Objects int
	ObjectErrors                    int
}

// PurgeSamples removes the synthetic «Nümunə» items (is_sample) with their
// relations, files, jobs, SEO, history and trash entries, takes them off the
// home page selection and deletes their media objects (del, nil: none).
// Real content is never touched: only rows marked is_sample.
func PurgeSamples(ctx context.Context, pool *pgxpool.Pool, del func(ctx context.Context, bucket, key string) error) (SampleReport, error) {
	var rep SampleReport
	q := db.New(pool)
	items, err := q.SampleItems(ctx)
	if err != nil {
		return rep, err
	}
	files, err := q.SampleMediaFiles(ctx)
	if err != nil {
		return rep, err
	}
	if del != nil {
		for _, f := range files {
			if err := del(ctx, f.Bucket, f.ObjectKey); err != nil {
				rep.ObjectErrors++
				continue
			}
			rep.Objects++
		}
	}
	kinds, ids := make([]string, len(items)), make([]string, len(items))
	for i, it := range items {
		kinds[i], ids[i] = it.Kind, it.ID
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		t := db.New(tx)
		if err := t.ClearSampleFeatured(ctx, ids); err != nil {
			return err
		}
		n, err := t.DeleteSampleHistory(ctx, db.DeleteSampleHistoryParams{Kinds: kinds, Ids: ids})
		if err != nil {
			return err
		}
		rep.Versions = int(n)
		if n, err = t.DeleteSampleTrash(ctx); err != nil {
			return err
		}
		rep.Trash = int(n)
		if n, err = t.DeleteSampleItems(ctx); err != nil {
			return err
		}
		rep.Items = int(n)
		return nil
	})
	return rep, err
}

// CountSamples counts the synthetic «Nümunə» items.
func CountSamples(ctx context.Context, pool *pgxpool.Pool) (int64, error) {
	return db.New(pool).CountSampleItems(ctx)
}
