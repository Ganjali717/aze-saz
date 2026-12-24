package cmstest

import (
	"context"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// EmptyLibrary has nothing in it: the tests of the library run on PostgreSQL.
type EmptyLibrary struct{}

var _ cms.Library = EmptyLibrary{}

// LibraryItems implements cms.Library.
func (EmptyLibrary) LibraryItems(context.Context, cms.LibraryQuery) ([]cms.LibraryItem, error) {
	return []cms.LibraryItem{}, nil
}

// CountLibrary implements cms.Library.
func (EmptyLibrary) CountLibrary(context.Context, cms.LibraryQuery) (int, error) { return 0, nil }

// LibraryKinds implements cms.Library.
func (EmptyLibrary) LibraryKinds(context.Context) (map[domain.MediaKind]int, error) {
	return map[domain.MediaKind]int{}, nil
}

// Folders implements cms.Library.
func (EmptyLibrary) Folders(context.Context) ([]cms.Folder, error) { return []cms.Folder{}, nil }

// AddFolder implements cms.Library.
func (EmptyLibrary) AddFolder(context.Context, string) (string, error) { return "", nil }

// RenameFolder implements cms.Library.
func (EmptyLibrary) RenameFolder(context.Context, string, string) error { return cms.ErrNotFound }

// DeleteFolder implements cms.Library.
func (EmptyLibrary) DeleteFolder(context.Context, string) error { return cms.ErrNotFound }

// MoveToFolder implements cms.Library.
func (EmptyLibrary) MoveToFolder(context.Context, []string, *string) error { return nil }

// MediaUsage implements cms.Library.
func (EmptyLibrary) MediaUsage(context.Context, string) ([]cms.Usage, error) {
	return []cms.Usage{}, nil
}
