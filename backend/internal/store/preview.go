package store

import (
	"context"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// WithPreview wraps s so that public reads (PublicOnly) also return
// unpublished items (Preview): drafts are marked IsDraft and the UI shows the
// «Yoxlanılır» badge. It is used only in development and staging, where the
// editors review imported research data (EM, M1.6); production serves the
// store unwrapped.
func WithPreview(s Store) Store { return preview{s} }

type preview struct{ Store }

func (p preview) Ashiqs() Collection[domain.Ashiq] { return previewOf(p.Store.Ashiqs()) }
func (p preview) Havas() Collection[domain.Hava]   { return previewOf(p.Store.Havas()) }
func (p preview) Poems() Collection[domain.Poem]   { return previewOf(p.Store.Poems()) }
func (p preview) Publications() Collection[domain.Publication] {
	return previewOf(p.Store.Publications())
}
func (p preview) Media() Collection[domain.MediaAsset]       { return previewOf(p.Store.Media()) }
func (p preview) Notations() Collection[domain.Notation]     { return previewOf(p.Store.Notations()) }
func (p preview) Places() Collection[domain.Place]           { return previewOf(p.Store.Places()) }
func (p preview) Archive() Collection[domain.ArchiveItem]    { return previewOf(p.Store.Archive()) }
func (p preview) Lessons() Collection[domain.Lesson]         { return previewOf(p.Store.Lessons()) }
func (p preview) News() Collection[domain.News]              { return previewOf(p.Store.News()) }
func (p preview) Pages() Collection[domain.Page]             { return previewOf(p.Store.Pages()) }
func (p preview) Sources() Collection[domain.Source]         { return previewOf(p.Store.Sources()) }
func (p preview) Glossary() Collection[domain.GlossaryTerm]  { return previewOf(p.Store.Glossary()) }
func (p preview) Instruments() Collection[domain.Instrument] { return previewOf(p.Store.Instruments()) }
func (p preview) Images() Collection[domain.Image]           { return previewOf(p.Store.Images()) }

func (p preview) Totals(ctx context.Context, kinds []domain.Kind, v Visibility) (map[domain.Kind]int, error) {
	return p.Store.Totals(ctx, kinds, widen(v))
}

func (p preview) PlaceTree(ctx context.Context, v Visibility) ([]PlaceNode, error) {
	return p.Store.PlaceTree(ctx, widen(v))
}

type previewCollection[T any] struct{ Collection[T] }

func previewOf[T any](c Collection[T]) Collection[T] { return previewCollection[T]{c} }

func widen(v Visibility) Visibility {
	if v == PublicOnly {
		return Preview
	}
	return v
}

func (c previewCollection[T]) List(ctx context.Context, q Query) (Page[T], error) {
	q.Visibility = widen(q.Visibility)
	return c.Collection.List(ctx, q)
}

func (c previewCollection[T]) BySlug(ctx context.Context, slug string, v Visibility) (T, error) {
	return c.Collection.BySlug(ctx, slug, widen(v))
}

func (c previewCollection[T]) ByIDs(ctx context.Context, ids []string, v Visibility) ([]T, error) {
	return c.Collection.ByIDs(ctx, ids, widen(v))
}

func (c previewCollection[T]) Neighbours(ctx context.Context, slug string, v Visibility) (T, T, error) {
	return c.Collection.Neighbours(ctx, slug, widen(v))
}
