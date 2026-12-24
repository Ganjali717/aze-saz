package cms

import (
	"context"
	"fmt"
	"net/url"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
)

// LibraryItem is a tile of the media library (mockup A19).
type LibraryItem struct {
	ID          string           `json:"id"`
	Title       string           `json:"title"`
	Kind        domain.MediaKind `json:"kind"`
	DurationSec *int             `json:"durationSec"`
	YouTube     bool             `json:"youtube"`
	Workflow    domain.Workflow  `json:"workflow"`
	Rights      domain.Rights    `json:"rights"`
	UpdatedAt   time.Time        `json:"updatedAt"`
	FolderID    *string          `json:"folderId"`
	// Status of the last upload (media_jobs); "" = never uploaded.
	Status string `json:"status"`
	Error  string `json:"error,omitempty"`
	Scan   string `json:"scan,omitempty"`
}

// Folder of the library.
type Folder struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Count int    `json:"count"`
}

// LibraryQuery filters the library.
type LibraryQuery struct {
	Kind   domain.MediaKind
	Folder string
	Text   string // folded by the service
	Limit  int
	Offset int
}

// LibraryPage is a page of tiles with the folders and the counts by kind.
type LibraryPage struct {
	PageOf[LibraryItem]
	Kinds   map[domain.MediaKind]int `json:"kinds"`
	Folders []Folder                 `json:"folders"`
}

// Usage is one place a media item is shown in.
type Usage struct {
	Kind  domain.Kind `json:"kind"`
	ID    string      `json:"id"`
	Title string      `json:"title"`
	How   string      `json:"how"` // image, text or relation
}

// Library stores folders and lists media.
type Library interface {
	LibraryItems(ctx context.Context, q LibraryQuery) ([]LibraryItem, error)
	CountLibrary(ctx context.Context, q LibraryQuery) (int, error) // Limit and Offset aside
	LibraryKinds(ctx context.Context) (map[domain.MediaKind]int, error)
	Folders(ctx context.Context) ([]Folder, error)
	AddFolder(ctx context.Context, name string) (string, error) // ErrConflict: the name is taken
	RenameFolder(ctx context.Context, id, name string) error    // ErrNotFound, ErrConflict
	DeleteFolder(ctx context.Context, id string) error          // ErrNotFound
	MoveToFolder(ctx context.Context, ids []string, folder *string) error
	MediaUsage(ctx context.Context, id string) ([]Usage, error)
}

// SetLibrary turns on the media library.
func (s *Service) SetLibrary(l Library) { s.library = l }

func (s *Service) libraryOK(p Principal, edit bool) error {
	if s.library == nil {
		return ErrUnavailable
	}
	if edit && !CanEditKind(p.Role, domain.KindMedia) {
		return ErrForbidden
	}
	return Require(p, ActRead)
}

// LibraryQueryOf reads the filter from a query string.
func LibraryQueryOf(q url.Values) LibraryQuery {
	return LibraryQuery{Kind: domain.MediaKind(q.Get("kind")), Folder: q.Get("folder"), Text: q.Get("q")}
}

func normLibrary(q *LibraryQuery) error {
	kinds := []domain.MediaKind{"", domain.MediaAudio, domain.MediaVideo, domain.MediaImage, domain.MediaDocument}
	if !slices.Contains(kinds, q.Kind) || (q.Folder != "" && !uuidRe.MatchString(q.Folder)) || len(q.Text) > 200 {
		return ValidationError{"invalid query"}
	}
	q.Text = search.Fold(q.Text)
	return nil
}

// libraryRefs lists every media item under a filter of the library.
func (s *Service) libraryRefs(ctx context.Context, p Principal, filter string) ([]domain.Ref, error) {
	if err := s.libraryOK(p, true); err != nil {
		return nil, err
	}
	v, err := url.ParseQuery(filter)
	if err != nil {
		return nil, ValidationError{"invalid filter"}
	}
	q := LibraryQueryOf(v)
	if err := normLibrary(&q); err != nil {
		return nil, err
	}
	q.Limit = MaxAll + 1
	items, err := s.library.LibraryItems(ctx, q)
	if err != nil {
		return nil, err
	}
	if len(items) > MaxAll {
		return nil, ValidationError{tooMany}
	}
	refs := make([]domain.Ref, len(items))
	for i, it := range items {
		refs[i] = domain.Ref{Kind: domain.KindMedia, ID: it.ID}
	}
	return refs, nil
}

// ListLibrary returns a page of the media library.
func (s *Service) ListLibrary(ctx context.Context, p Principal, q LibraryQuery, pg Paging) (LibraryPage, error) {
	if err := s.libraryOK(p, false); err != nil {
		return LibraryPage{}, err
	}
	if err := normLibrary(&q); err != nil {
		return LibraryPage{}, err
	}
	q.Limit, q.Offset = pg.Size, pg.Offset()
	items, err := s.library.LibraryItems(ctx, q)
	if err != nil {
		return LibraryPage{}, err
	}
	total, err := s.library.CountLibrary(ctx, q)
	if err != nil {
		return LibraryPage{}, err
	}
	out := LibraryPage{PageOf: pageOf(items, total, pg)}
	if out.Kinds, err = s.library.LibraryKinds(ctx); err != nil {
		return LibraryPage{}, err
	}
	out.Folders, err = s.library.Folders(ctx)
	return out, err
}

const (
	maxFolders    = 200
	maxFolderName = 60
)

func folderName(name string) (string, error) {
	name = strings.Join(strings.Fields(name), " ")
	if n := utf8.RuneCountInString(name); n == 0 || n > maxFolderName || strings.ContainsAny(name, "<>") {
		return "", ValidationError{fmt.Sprintf("name: 1–%d characters, no < >", maxFolderName)}
	}
	return name, nil
}

// AddFolder makes a folder.
func (s *Service) AddFolder(ctx context.Context, p Principal, name string) (Folder, error) {
	if err := s.libraryOK(p, true); err != nil {
		return Folder{}, err
	}
	name, err := folderName(name)
	if err != nil {
		return Folder{}, err
	}
	have, err := s.library.Folders(ctx)
	if err != nil {
		return Folder{}, err
	}
	if len(have) >= maxFolders {
		return Folder{}, ValidationError{fmt.Sprintf("at most %d folders", maxFolders)}
	}
	id, err := s.library.AddFolder(ctx, name)
	if err != nil {
		return Folder{}, err
	}
	return Folder{ID: id, Name: name}, s.auditFolder(ctx, p, "folder_added", map[string]any{"name": name})
}

// RenameFolder gives a folder another name.
func (s *Service) RenameFolder(ctx context.Context, p Principal, id, name string) error {
	if err := s.libraryOK(p, true); err != nil {
		return err
	}
	name, err := folderName(name)
	if err != nil {
		return err
	}
	if !uuidRe.MatchString(id) {
		return ErrNotFound
	}
	if err := s.library.RenameFolder(ctx, id, name); err != nil {
		return err
	}
	return s.auditFolder(ctx, p, "folder_renamed", map[string]any{"name": name})
}

// DeleteFolder removes a folder; its files stay in the library.
func (s *Service) DeleteFolder(ctx context.Context, p Principal, id string) error {
	if err := s.libraryOK(p, true); err != nil {
		return err
	}
	if !uuidRe.MatchString(id) {
		return ErrNotFound
	}
	if err := s.library.DeleteFolder(ctx, id); err != nil {
		return err
	}
	return s.auditFolder(ctx, p, "folder_deleted", nil)
}

// MoveToFolder puts media items into a folder; nil takes them out. A filter
// instead of ids: everything under it.
func (s *Service) MoveToFolder(ctx context.Context, p Principal, ids []string, filter, folder *string) error {
	if err := s.libraryOK(p, true); err != nil {
		return err
	}
	if len(ids) > MaxBulk || (len(ids) == 0) == (filter == nil) {
		return ValidationError{fmt.Sprintf("at most %d items at once, or a filter", MaxBulk)}
	}
	if filter != nil {
		refs, err := s.libraryRefs(ctx, p, *filter)
		if err != nil {
			return err
		}
		for _, r := range refs {
			ids = append(ids, r.ID)
		}
	}
	if folder != nil {
		have, err := s.library.Folders(ctx)
		if err != nil {
			return err
		}
		if !slices.ContainsFunc(have, func(f Folder) bool { return f.ID == *folder }) {
			return ErrNotFound
		}
	}
	if err := s.library.MoveToFolder(ctx, ids, folder); err != nil {
		return err
	}
	return s.auditFolder(ctx, p, "folder_moved", map[string]any{"items": len(ids)})
}

func (s *Service) auditFolder(ctx context.Context, p Principal, action string, diff map[string]any) error {
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: action, Diff: diff})
}

// MediaUsage lists where a media item is used («İstifadə olunur — 2 yerdə»).
func (s *Service) MediaUsage(ctx context.Context, p Principal, id string) ([]Usage, error) {
	if err := s.libraryOK(p, false); err != nil {
		return nil, err
	}
	out, err := s.library.MediaUsage(ctx, id)
	if err != nil {
		return nil, err
	}
	refs := make([]domain.Ref, len(out))
	for i, u := range out {
		refs[i] = domain.Ref{Kind: u.Kind, ID: u.ID}
	}
	titles, err := s.content.Titles(ctx, refs)
	if err != nil {
		return nil, err
	}
	for i := range out {
		out[i].Title = titles[refs[i]]
	}
	return out, nil
}
