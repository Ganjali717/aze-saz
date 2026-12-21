package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"math"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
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
	var stats LoadStats
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		q := db.New(tx)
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
				ToKind: string(r.To.Kind), ToID: r.To.ID, SourceID: r.SourceID, Status: string(r.Status), Note: r.Note,
			}); err != nil {
				return fmt.Errorf("relation %s: %w", r.ID, err)
			}
			stats.Relations++
		}
		f := db.UpsertFeaturedParams{AshiqIds: nonNil(d.Featured.AshiqIDs), HavaIds: nonNil(d.Featured.HavaIDs)}
		if w := d.Featured.HavaOfWeek; w != nil {
			f.HavaOfWeekID, f.HavaOfWeekFrom, f.HavaOfWeekTo = &w.HavaID, w.From, w.To
		}
		return q.UpsertFeatured(ctx, f)
	})
	return stats, err
}

// writeIndex upserts the items row of r and rewrites its item_fields in the
// caller's transaction, so the derived values never disagree with the item.
func writeIndex(ctx context.Context, q *db.Queries, r derive.Row) (int, error) {
	e := r.Editorial
	if err := q.UpsertItem(ctx, db.UpsertItemParams{
		Kind: string(r.Kind), ID: r.ID, Slug: r.Slug, Workflow: string(e.Workflow),
		SourceStatus: string(e.SourceStatus), Rights: string(e.Rights), SourceIds: nonNil(e.SourceIDs),
		EditorNote: e.EditorNote, IsSample: e.IsSample, UpdatedAt: e.UpdatedAt,
		SortKey: r.SortKey, SearchNorm: r.SearchNorm,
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
			ParentID: p.ParentID, MapX: p.MapX, MapY: p.MapY,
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
			Field: p.Field, Abstract: p.Abstract, Meta: meta,
		}))
	}
	for _, m := range d.Media {
		check("media", m.ID, q.UpsertMediaAsset(ctx, db.UpsertMediaAssetParams{
			ID: m.ID, Title: m.Title, MediaType: m.Type, MediaKind: string(m.Kind), DurationSec: toInt32(m.DurationSec),
			RecordedAt: m.RecordedAt, Transcript: m.Transcript,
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
		check("page", p.ID, q.UpsertPage(ctx, db.UpsertPageParams{
			ID: p.ID, Section: string(p.Section), Title: p.Title, PageOrder: clampInt32(p.Order), Lead: p.Lead, Body: p.Body,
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
			ID: i.ID, Name: i.Name, AltNames: nonNil(i.AltNames), Tradition: i.Tradition,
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
