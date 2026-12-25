package postgres

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres/db"
)

// Mapping between generated rows and domain types. Nullable integers are
// int32 in the database and int in the domain.

func editorial(i db.Item) domain.Editorial {
	return domain.Editorial{
		Workflow: domain.Workflow(i.Workflow), SourceStatus: domain.SourceStatus(i.SourceStatus),
		Rights: domain.Rights(i.Rights), SourceIDs: i.SourceIds, EditorNote: i.EditorNote, Unknown: i.UnknownFields, Rev: i.Rev, Rich: richDocs(i.Rich), Image: itemImage(i.Image),
		IsSample: i.IsSample, UpdatedAt: i.UpdatedAt.UTC(), IsDraft: i.Workflow != string(domain.WfPublished),
	}
}

// richDocs reads the stored documents; {} is nil.
func richDocs(raw []byte) domain.RichDocs {
	var d domain.RichDocs
	if len(raw) < 3 || json.Unmarshal(raw, &d) != nil {
		return nil
	}
	return d
}

func itemImage(raw []byte) *domain.ItemImage {
	var x *domain.ItemImage
	if len(raw) == 0 || json.Unmarshal(raw, &x) != nil {
		return nil
	}
	return x
}

func imageJSON(x *domain.ItemImage) []byte {
	if x == nil {
		return nil
	}
	b, err := json.Marshal(x)
	if err != nil {
		return nil // plain strings and numbers: does not happen
	}
	return b
}

func richJSON(d domain.RichDocs) []byte {
	b, err := json.Marshal(d)
	if err != nil || len(d) == 0 {
		return []byte("{}")
	}
	return b
}

func toInt(v *int32) *int {
	if v == nil {
		return nil
	}
	n := int(*v)
	return &n
}

func toInt32(v *int) *int32 {
	if v == nil {
		return nil
	}
	n := int32(min(max(*v, -1<<31), 1<<31-1))
	return &n
}

func features(xs []string) []domain.HavaFeature {
	out := make([]domain.HavaFeature, len(xs))
	for i, x := range xs {
		out[i] = domain.HavaFeature(x)
	}
	return out
}

func featureStrings(xs []domain.HavaFeature) []string {
	out := make([]string, len(xs))
	for i, x := range xs {
		out[i] = string(x)
	}
	return out
}

// byID collects mapped rows into a map keyed by id.
func byID[R, T any](rows []R, err error, conv func(R) (string, T, error)) (map[string]T, error) {
	if err != nil {
		return nil, err
	}
	out := make(map[string]T, len(rows))
	for _, r := range rows {
		id, it, err := conv(r)
		if err != nil {
			return nil, err
		}
		out[id] = it
	}
	return out, nil
}

func fetchAshiqs(ctx context.Context, q *db.Queries, ids []string) (map[string]domain.Ashiq, error) {
	rows, err := q.GetAshiqs(ctx, ids)
	return byID(rows, err, func(r db.GetAshiqsRow) (string, domain.Ashiq, error) {
		a := r.Ashiq
		return a.ID, domain.Ashiq{
			Editorial: editorial(r.Item), ID: a.ID, Slug: r.Item.Slug, DisplayName: a.DisplayName, Name: a.Name,
			SortKey: r.Item.SortKey, Letter: a.Letter, AltNames: a.AltNames, Role: domain.AshiqRole(a.Role),
			Period: a.Period, PlaceID: a.PlaceID, Genres: a.Genres, Glyph: a.Glyph,
			BirthYear: toInt(a.BirthYear), DeathYear: toInt(a.DeathYear), Bio: a.Bio, Portrait: a.Portrait,
		}, nil
	})
}

func fetchHavas(ctx context.Context, q *db.Queries, ids []string) (map[string]domain.Hava, error) {
	rows, err := q.GetHavas(ctx, ids)
	return byID(rows, err, func(r db.GetHavasRow) (string, domain.Hava, error) {
		h := r.Hava
		return h.ID, domain.Hava{
			Editorial: editorial(r.Item), ID: h.ID, Slug: r.Item.Slug, Name: h.Name, SortKey: r.Item.SortKey,
			AltNames: h.AltNames, Group: h.HavaGroup, Features: features(h.Features), DurationSec: toInt(h.DurationSec),
			Mode: h.Mode, Meter: h.Meter, Origin: h.Origin, Description: h.Description,
			Tuning: h.Tuning, PoemForm: h.PoemForm, Region: h.Region,
		}, nil
	})
}

func fetchPoems(ctx context.Context, q *db.Queries, ids []string) (map[string]domain.Poem, error) {
	rows, err := q.GetPoems(ctx, ids)
	return byID(rows, err, func(r db.GetPoemsRow) (string, domain.Poem, error) {
		p := r.Poem
		var text domain.PoemText
		if err := json.Unmarshal(p.Body, &text); err != nil {
			return "", domain.Poem{}, err
		}
		if text.Variants == nil {
			text.Variants = []domain.PoemVariant{}
		}
		return p.ID, domain.Poem{
			Editorial: editorial(r.Item), ID: p.ID, Slug: r.Item.Slug, Title: p.Title, SortKey: r.Item.SortKey,
			Genre: p.Genre, Topic: p.Topic, IsEpic: p.IsEpic, Chapters: p.Chapters, Text: text,
		}, nil
	})
}

func fetchPublications(ctx context.Context, q *db.Queries, ids []string) (map[string]domain.Publication, error) {
	rows, err := q.GetPublications(ctx, ids)
	return byID(rows, err, func(r db.GetPublicationsRow) (string, domain.Publication, error) {
		p := r.Publication
		meta := map[string]any{}
		if err := json.Unmarshal(p.Meta, &meta); err != nil {
			return "", domain.Publication{}, err
		}
		return p.ID, domain.Publication{
			Editorial: editorial(r.Item), ID: p.ID, Slug: r.Item.Slug, Title: p.Title, SortKey: r.Item.SortKey,
			Type: p.PubType, Authors: p.Authors, Year: toInt(p.Year), Field: p.Field, Abstract: p.Abstract, Meta: meta, PDFMediaID: p.PdfMediaID,
		}, nil
	})
}

func fetchMedia(ctx context.Context, q *db.Queries, ids []string) (map[string]domain.MediaAsset, error) {
	rows, err := q.GetMediaAssets(ctx, ids)
	return byID(rows, err, func(r db.GetMediaAssetsRow) (string, domain.MediaAsset, error) {
		m := r.MediaAsset
		var yt *domain.YouTubeRef
		if len(m.Youtube) > 0 {
			yt = &domain.YouTubeRef{}
			if err := json.Unmarshal(m.Youtube, yt); err != nil {
				return "", domain.MediaAsset{}, fmt.Errorf("media %s: youtube: %w", m.ID, err)
			}
		}
		return m.ID, domain.MediaAsset{
			YouTube:   yt,
			Editorial: editorial(r.Item), ID: m.ID, Slug: r.Item.Slug, Title: m.Title, SortKey: r.Item.SortKey,
			Type: m.MediaType, Kind: domain.MediaKind(m.MediaKind), DurationSec: toInt(m.DurationSec),
			RecordedAt: m.RecordedAt, Transcript: m.Transcript,
			License: m.License, LicenseURL: m.LicenseUrl, Author: m.Author, SourceURL: m.SourceUrl,
		}, nil
	})
}

func fetchNotations(ctx context.Context, q *db.Queries, ids []string) (map[string]domain.Notation, error) {
	rows, err := q.GetNotations(ctx, ids)
	return byID(rows, err, func(r db.GetNotationsRow) (string, domain.Notation, error) {
		n := r.Notation
		return n.ID, domain.Notation{
			Editorial: editorial(r.Item), ID: n.ID, Slug: r.Item.Slug, Title: n.Title, SortKey: r.Item.SortKey,
			HavaID: n.HavaID, Note: n.Note,
		}, nil
	})
}

func fetchPlaces(ctx context.Context, q *db.Queries, ids []string) (map[string]domain.Place, error) {
	rows, err := q.GetPlaces(ctx, ids)
	return byID(rows, err, func(r db.GetPlacesRow) (string, domain.Place, error) {
		p := r.Place
		return p.ID, domain.Place{
			Editorial: editorial(r.Item), ID: p.ID, Slug: r.Item.Slug, Name: p.Name, SortKey: r.Item.SortKey,
			HistName: p.HistoricalName, ModernName: p.ModernName, Level: domain.PlaceLevel(p.Level),
			ParentID: p.ParentID, MapX: p.MapX, MapY: p.MapY, AltNames: p.AltNames, Lat: p.Lat, Lon: p.Lon,
		}, nil
	})
}

func fetchArchive(ctx context.Context, q *db.Queries, ids []string) (map[string]domain.ArchiveItem, error) {
	rows, err := q.GetArchiveItems(ctx, ids)
	return byID(rows, err, func(r db.GetArchiveItemsRow) (string, domain.ArchiveItem, error) {
		a := r.ArchiveItem
		return a.ID, domain.ArchiveItem{
			Editorial: editorial(r.Item), ID: a.ID, Slug: r.Item.Slug, Title: a.Title, SortKey: r.Item.SortKey,
			Type: a.ArchiveType, Glyph: a.Glyph, Description: a.Description, Date: a.ItemDate,
		}, nil
	})
}

func fetchLessons(ctx context.Context, q *db.Queries, ids []string) (map[string]domain.Lesson, error) {
	rows, err := q.GetLessons(ctx, ids)
	return byID(rows, err, func(r db.GetLessonsRow) (string, domain.Lesson, error) {
		l := r.Lesson
		return l.ID, domain.Lesson{
			Editorial: editorial(r.Item), ID: l.ID, Slug: r.Item.Slug, Title: l.Title, SortKey: r.Item.SortKey,
			Category: l.Category, Level: l.Level, Steps: l.Steps,
		}, nil
	})
}

func fetchNews(ctx context.Context, q *db.Queries, ids []string) (map[string]domain.News, error) {
	rows, err := q.GetNews(ctx, ids)
	return byID(rows, err, func(r db.GetNewsRow) (string, domain.News, error) {
		n := r.News
		return n.ID, domain.News{
			Editorial: editorial(r.Item), ID: n.ID, Slug: r.Item.Slug, Title: n.Title, SortKey: r.Item.SortKey,
			Category: n.Category, Date: n.NewsDate, Lead: n.Lead, Body: n.Body,
		}, nil
	})
}

func fetchPages(ctx context.Context, q *db.Queries, ids []string) (map[string]domain.Page, error) {
	rows, err := q.GetPages(ctx, ids)
	return byID(rows, err, func(r db.GetPagesRow) (string, domain.Page, error) {
		p := r.Page
		page := domain.Page{
			Editorial: editorial(r.Item), ID: p.ID, Slug: r.Item.Slug, Section: domain.PageSection(p.Section),
			Title: p.Title, SortKey: r.Item.SortKey, Order: int(p.PageOrder), Lead: p.Lead, Body: p.Body,
		}
		if err := json.Unmarshal(p.Facts, &page.Facts); err != nil {
			return "", page, fmt.Errorf("page %s facts: %w", p.ID, err)
		}
		if err := json.Unmarshal(p.Lists, &page.Lists); err != nil {
			return "", page, fmt.Errorf("page %s lists: %w", p.ID, err)
		}
		return p.ID, page, nil
	})
}

func fetchSources(ctx context.Context, q *db.Queries, ids []string) (map[string]domain.Source, error) {
	rows, err := q.GetSources(ctx, ids)
	return byID(rows, err, func(r db.GetSourcesRow) (string, domain.Source, error) {
		s := r.Source
		return s.ID, domain.Source{
			Editorial: editorial(r.Item), ID: s.ID, Title: s.Title, SortKey: r.Item.SortKey,
			Type: s.SourceType, Citation: s.Citation, URL: s.Url,
		}, nil
	})
}

func fetchGlossary(ctx context.Context, q *db.Queries, ids []string) (map[string]domain.GlossaryTerm, error) {
	rows, err := q.GetGlossaryTerms(ctx, ids)
	return byID(rows, err, func(r db.GetGlossaryTermsRow) (string, domain.GlossaryTerm, error) {
		g := r.GlossaryTerm
		return g.ID, domain.GlossaryTerm{
			Editorial: editorial(r.Item), ID: g.ID, Slug: r.Item.Slug, Term: g.Term, SortKey: r.Item.SortKey,
			Definition: g.Definition,
		}, nil
	})
}

func fetchInstruments(ctx context.Context, q *db.Queries, ids []string) (map[string]domain.Instrument, error) {
	rows, err := q.GetInstruments(ctx, ids)
	return byID(rows, err, func(r db.GetInstrumentsRow) (string, domain.Instrument, error) {
		i := r.Instrument
		parts := []domain.InstrumentPart{}
		if err := json.Unmarshal(i.Parts, &parts); err != nil {
			return "", domain.Instrument{}, err
		}
		return i.ID, domain.Instrument{
			Editorial: editorial(r.Item), ID: i.ID, Slug: r.Item.Slug, Name: i.Name, SortKey: r.Item.SortKey,
			AltNames: i.AltNames, Summary: i.Summary, Description: i.Description, History: i.History, Tradition: i.Tradition, Strings: toInt(i.NumStrings), Frets: toInt(i.NumFrets),
			Parts: parts, Images: i.Images,
		}, nil
	})
}

func fetchImages(ctx context.Context, q *db.Queries, ids []string) (map[string]domain.Image, error) {
	rows, err := q.GetImages(ctx, ids)
	return byID(rows, err, func(r db.GetImagesRow) (string, domain.Image, error) {
		im := r.Image
		return im.ID, domain.Image{
			Editorial: editorial(r.Item), ID: im.ID, Slug: r.Item.Slug, Title: im.Title, SortKey: r.Item.SortKey,
			File: im.File, URL: im.Url, PageURL: im.PageUrl, Author: im.Author, Licenses: im.Licenses,
			Taken: im.Taken, Subject: im.Subject,
		}, nil
	})
}
