package service

import (
	"context"
	"errors"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// Preview is what the public page of an item gets, for an item in any state:
// the editor's live preview (V2Redaktor). Only the item itself may be a
// draft; everything linked to it is as visitors see it.
func (c *Catalog) Preview(ctx context.Context, kind domain.Kind, slug string) (any, error) {
	p := *c
	p.s = previewStore{Store: c.s, kind: kind, slug: slug}
	switch kind {
	case domain.KindAshiq:
		return p.Ashiq(ctx, slug)
	case domain.KindHava:
		return p.Hava(ctx, slug)
	case domain.KindPoem:
		return p.Poem(ctx, slug)
	case domain.KindPublication:
		return p.Publication(ctx, slug)
	case domain.KindMedia:
		return p.MediaItem(ctx, slug)
	case domain.KindPlace:
		return p.Place(ctx, slug)
	case domain.KindArchive:
		return p.ArchiveItem(ctx, slug)
	case domain.KindLesson:
		return p.Lesson(ctx, slug)
	case domain.KindNews:
		return p.NewsItem(ctx, slug)
	case domain.KindPage:
		return p.Page(ctx, slug)
	case domain.KindInstrument:
		return p.Instrument(ctx, slug)
	}
	return nil, ErrNotFound // no page of its own
}

// previewStore shows one item whatever its state.
type previewStore struct {
	store.Store
	kind domain.Kind
	slug string
}

type previewed[T any] struct {
	store.Collection[T]
	slug string
}

func (p previewed[T]) BySlug(ctx context.Context, slug string, v store.Visibility) (T, error) {
	if slug == p.slug {
		v = store.AllStates
	}
	return p.Collection.BySlug(ctx, slug, v)
}

// Neighbours: a draft has no place in the public order yet.
func (p previewed[T]) Neighbours(ctx context.Context, slug string, v store.Visibility) (prev, next T, err error) {
	prev, next, err = p.Collection.Neighbours(ctx, slug, v)
	if slug == p.slug && errors.Is(err, store.ErrNotFound) {
		err = nil
	}
	return prev, next, err
}

func only[T any](p previewStore, kind domain.Kind, c store.Collection[T]) store.Collection[T] {
	if p.kind != kind {
		return c
	}
	return previewed[T]{Collection: c, slug: p.slug}
}

func (p previewStore) Ashiqs() store.Collection[domain.Ashiq] {
	return only(p, domain.KindAshiq, p.Store.Ashiqs())
}
func (p previewStore) Havas() store.Collection[domain.Hava] {
	return only(p, domain.KindHava, p.Store.Havas())
}
func (p previewStore) Poems() store.Collection[domain.Poem] {
	return only(p, domain.KindPoem, p.Store.Poems())
}
func (p previewStore) Publications() store.Collection[domain.Publication] {
	return only(p, domain.KindPublication, p.Store.Publications())
}
func (p previewStore) Media() store.Collection[domain.MediaAsset] {
	return only(p, domain.KindMedia, p.Store.Media())
}
func (p previewStore) Places() store.Collection[domain.Place] {
	return only(p, domain.KindPlace, p.Store.Places())
}
func (p previewStore) Archive() store.Collection[domain.ArchiveItem] {
	return only(p, domain.KindArchive, p.Store.Archive())
}
func (p previewStore) Lessons() store.Collection[domain.Lesson] {
	return only(p, domain.KindLesson, p.Store.Lessons())
}
func (p previewStore) News() store.Collection[domain.News] {
	return only(p, domain.KindNews, p.Store.News())
}
func (p previewStore) Pages() store.Collection[domain.Page] {
	return only(p, domain.KindPage, p.Store.Pages())
}
func (p previewStore) Instruments() store.Collection[domain.Instrument] {
	return only(p, domain.KindInstrument, p.Store.Instruments())
}
