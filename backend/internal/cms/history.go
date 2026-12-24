package cms

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// Version is one saved state of an item. Doc is empty in lists.
type Version struct {
	N          int       `json:"n"`
	Action     string    `json:"action"`
	ActorEmail string    `json:"actorEmail"`
	SavedAt    time.Time `json:"savedAt"`
	Doc        *ItemDoc  `json:"doc,omitempty"`
}

// TrashEntry is a deleted item with everything needed to bring it back:
// fields, editorial envelope, workflow and every relation touching it.
type TrashEntry struct {
	Kind       domain.Kind `json:"kind"`
	ID         string      `json:"id"`
	Title      string      `json:"title"`
	ActorEmail string      `json:"actorEmail"`
	DeletedAt  time.Time   `json:"deletedAt"`
	Doc        *ItemDoc    `json:"doc,omitempty"`
}

// History stores versions and the trash.
type History interface {
	AddVersion(ctx context.Context, doc ItemDoc, action, actorEmail string, at time.Time) (int, error)
	// AmendVersion replaces the newest version when it has this action and
	// actor and is younger than since; false = it did not.
	AmendVersion(ctx context.Context, doc ItemDoc, action, actorEmail string, since time.Time) (bool, error)
	Versions(ctx context.Context, kind domain.Kind, id string) ([]Version, error)     // newest first, no Doc
	Version(ctx context.Context, kind domain.Kind, id string, n int) (Version, error) // ErrNotFound
	DeleteVersions(ctx context.Context, kind domain.Kind, id string) error
	PutTrash(ctx context.Context, e TrashEntry) error
	CountTrash(ctx context.Context) (int, error)
	OldTrash(ctx context.Context, before time.Time) ([]TrashEntry, error)          // deleted before, oldest first; a part of many
	TrashList(ctx context.Context, pg Paging) ([]TrashEntry, error)                // newest first, no Doc
	TrashGet(ctx context.Context, kind domain.Kind, id string) (TrashEntry, error) // ErrNotFound
	TrashRemove(ctx context.Context, kind domain.Kind, id string) error
}

// SetHistory turns on versions and the trash. Without it Delete removes an
// item for good (the M3 behaviour) and no versions are kept.
func (s *Service) SetHistory(h History) { s.hist = h }

const (
	actAutosaved = "item_autosaved"
	// Autosaves of one editor within this time are one version.
	autosaveWindow = 10 * time.Minute
)

// snapshot records the item as it is now. Before the first version of an
// item that existed before history was kept, its previous state is stored
// as version 1 ("baseline"), so the first edit can be undone too.
func (s *Service) snapshot(ctx context.Context, p Principal, old *ItemDoc, kind domain.Kind, id, action string) error {
	if s.hist == nil {
		return nil
	}
	if old != nil {
		vs, err := s.hist.Versions(ctx, kind, id)
		if err != nil {
			return err
		}
		if len(vs) == 0 {
			if _, err := s.hist.AddVersion(ctx, clean(*old), "baseline", "", old.UpdatedAt); err != nil {
				return err
			}
		}
	}
	cur, err := s.load(ctx, kind, id)
	if err != nil {
		return err
	}
	if action == actAutosaved {
		if done, err := s.hist.AmendVersion(ctx, clean(cur), action, p.Email, s.now().Add(-autosaveWindow)); err != nil || done {
			return err
		}
	}
	_, err = s.hist.AddVersion(ctx, clean(cur), action, p.Email, s.now())
	return err
}

func clean(d ItemDoc) ItemDoc {
	d.NextStates = nil
	return d
}

func (s *Service) historyOK() error {
	if err := s.contentOK(); err != nil {
		return err
	}
	if s.hist == nil {
		return ErrUnavailable
	}
	return nil
}

// Versions lists the saved states of an item, newest first.
func (s *Service) Versions(ctx context.Context, p Principal, kind domain.Kind, id string) ([]Version, error) {
	if err := s.historyOK(); err != nil {
		return nil, err
	}
	if err := Require(p, ActRead); err != nil {
		return nil, err
	}
	return s.hist.Versions(ctx, kind, id)
}

// VersionDiff is one version and what differs from the current item.
type VersionDiff struct {
	Version Version        `json:"version"`
	Diff    map[string]any `json:"diff"`
}

// Version returns version n with its difference to the current state.
func (s *Service) Version(ctx context.Context, p Principal, kind domain.Kind, id string, n int) (VersionDiff, error) {
	if err := s.historyOK(); err != nil {
		return VersionDiff{}, err
	}
	if err := Require(p, ActRead); err != nil {
		return VersionDiff{}, err
	}
	v, err := s.hist.Version(ctx, kind, id, n)
	if err != nil {
		return VersionDiff{}, err
	}
	cur, err := s.load(ctx, kind, id)
	if err != nil {
		return VersionDiff{}, err
	}
	return VersionDiff{Version: v, Diff: Diff(*v.Doc, cur)}, nil
}

// RestoreVersion saves the fields and editorial envelope of version n as
// the current state (a new version). Workflow and relations stay as they
// are: restoring text must not publish or unpublish anything.
func (s *Service) RestoreVersion(ctx context.Context, p Principal, kind domain.Kind, id string, n int) (ItemDoc, error) {
	if err := s.historyOK(); err != nil {
		return ItemDoc{}, err
	}
	if !CanEditKind(p.Role, kind) {
		return ItemDoc{}, ErrForbidden
	}
	v, err := s.hist.Version(ctx, kind, id, n)
	if err != nil {
		return ItemDoc{}, err
	}
	doc := *v.Doc
	doc.Kind, doc.ID = kind, id
	doc.Rev = 0 // the number of an old state
	return s.save(ctx, p, SaveInput{Doc: doc}, fmt.Sprintf("version_restored:%d", n))
}

// Trash lists deleted items, newest first.
func (s *Service) Trash(ctx context.Context, p Principal, pg Paging) (PageOf[TrashEntry], error) {
	if err := s.historyOK(); err != nil {
		return PageOf[TrashEntry]{}, err
	}
	if err := Require(p, ActTrash); err != nil {
		return PageOf[TrashEntry]{}, err
	}
	items, err := s.hist.TrashList(ctx, pg)
	if err != nil {
		return PageOf[TrashEntry]{}, err
	}
	total, err := s.hist.CountTrash(ctx)
	return pageOf(items, total, pg), err
}

// RestoreTrash brings a deleted item back as a draft, with the relations
// whose other end still exists. A slug taken since then is a conflict.
func (s *Service) RestoreTrash(ctx context.Context, p Principal, kind domain.Kind, id string) (ItemDoc, error) {
	if err := s.historyOK(); err != nil {
		return ItemDoc{}, err
	}
	if err := Require(p, ActTrash); err != nil {
		return ItemDoc{}, err
	}
	e, err := s.hist.TrashGet(ctx, kind, id)
	if err != nil {
		return ItemDoc{}, err
	}
	doc := *e.Doc
	if _, err := s.content.Get(ctx, kind, id); err == nil {
		return ItemDoc{}, ValidationError{"an item with this id exists again; rename it first"}
	} else if !errors.Is(err, ErrNotFound) {
		return ItemDoc{}, err
	}
	doc.Workflow, doc.UpdatedAt = domain.WfDraft, s.now()
	if err := s.content.Save(ctx, doc, true); err != nil {
		return ItemDoc{}, err
	}
	if _, err := s.putSEO(ctx, doc, nil); err != nil {
		return ItemDoc{}, err
	}
	if doc.Work != nil {
		if err := s.content.PutWork(ctx, kind, id, *doc.Work); err != nil {
			return ItemDoc{}, err
		}
	}
	self := domain.Ref{Kind: kind, ID: id}
	var refs []domain.Ref
	for _, r := range doc.Relations {
		refs = append(refs, r.From, r.To)
	}
	exists := map[domain.Ref]bool{}
	if len(refs) > 0 {
		if exists, err = s.content.Exists(ctx, refs); err != nil {
			return ItemDoc{}, err
		}
	}
	restored, dropped := 0, 0
	byFrom := map[domain.Ref][]domain.Relation{}
	for _, r := range doc.Relations {
		if !exists[r.From] || !exists[r.To] {
			dropped++
			continue
		}
		byFrom[r.From] = append(byFrom[r.From], r)
	}
	for from, rels := range byFrom {
		if from != self {
			// Incoming relation: add it back to the other item's own set.
			other, err := s.content.Get(ctx, from.Kind, from.ID)
			if err != nil {
				return ItemDoc{}, err
			}
			rels = append(outgoing(other.Relations, from), rels...)
		}
		if err := s.content.SetRelations(ctx, from, rels); err != nil {
			return ItemDoc{}, err
		}
		restored += len(byFrom[from])
	}
	if err := s.hist.TrashRemove(ctx, kind, id); err != nil {
		return ItemDoc{}, err
	}
	if err := s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "item_restored",
		EntityKind: string(kind), EntityID: id, Diff: map[string]any{"relations": []any{restored, dropped}}}); err != nil {
		return ItemDoc{}, err
	}
	if err := s.snapshot(ctx, p, nil, kind, id, "item_restored"); err != nil {
		return ItemDoc{}, err
	}
	return s.Get(ctx, p, kind, id)
}

// PurgeTrash removes a deleted item and its versions for good (super_admin).
func (s *Service) PurgeTrash(ctx context.Context, p Principal, kind domain.Kind, id string) error {
	if err := s.historyOK(); err != nil {
		return err
	}
	if err := Require(p, ActDelete); err != nil {
		return err
	}
	e, err := s.hist.TrashGet(ctx, kind, id)
	if err != nil {
		return err
	}
	if err := s.hist.TrashRemove(ctx, kind, id); err != nil {
		return err
	}
	if err := s.hist.DeleteVersions(ctx, kind, id); err != nil {
		return err
	}
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "item_purged",
		EntityKind: string(kind), EntityID: id, Diff: map[string]any{"title": e.Title}})
}

// TrashTTL is how long a deleted item can be brought back.
const TrashTTL = 30 * 24 * time.Hour

// CleanupTrash removes for good what has been in the trash longer than
// TrashTTL, with its versions. The journal keeps the titles.
func (s *Service) CleanupTrash(ctx context.Context) (int, error) {
	if s.hist == nil {
		return 0, nil
	}
	list, err := s.hist.OldTrash(ctx, s.now().Add(-TrashTTL))
	if err != nil {
		return 0, err
	}
	n := 0
	for _, e := range list {
		if err := s.hist.TrashRemove(ctx, e.Kind, e.ID); err != nil {
			return n, err
		}
		if err := s.hist.DeleteVersions(ctx, e.Kind, e.ID); err != nil {
			return n, err
		}
		if err := s.acc.Audit(ctx, AuditEntry{ActorEmail: "system", Action: "item_purged", EntityKind: string(e.Kind), EntityID: e.ID, Diff: map[string]any{"title": e.Title}}); err != nil {
			return n, err
		}
		n++
	}
	return n, nil
}

// docJSON is the stored form of a document (versions, trash).
func docJSON(d ItemDoc) ([]byte, error) { return json.Marshal(clean(d)) }

// DocFromJSON reads a stored document.
func DocFromJSON(b []byte) (*ItemDoc, error) {
	var d ItemDoc
	if err := json.Unmarshal(b, &d); err != nil {
		return nil, err
	}
	return &d, nil
}

// EncodeDoc is docJSON for the stores.
func EncodeDoc(d ItemDoc) ([]byte, error) { return docJSON(d) }
