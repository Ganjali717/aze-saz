package cms

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
)

// Bulk actions of the materials list.
const (
	BulkWorkflow = "workflow"
	BulkAssign   = "assign"
	BulkTags     = "tags"
	BulkTrash    = "trash"
	BulkRestore  = "restore" // takes BulkTrash back
)

// MaxBulk is how many items one request may change.
const MaxBulk = 200

const (
	maxTags   = 20
	maxTagLen = 40
)

// BulkRequest applies one action to several items.
type BulkRequest struct {
	Refs []domain.Ref `json:"refs"`
	// Filter instead of Refs: everything under a filter of the list, as in
	// its address. Library: the same for the media library.
	Filter  *string `json:"filter"`
	Library *string `json:"library"`

	Action string          `json:"action"`
	To     domain.Workflow `json:"to"` // workflow
	// AssigneeID of the new editor; null clears (assign).
	AssigneeID *string `json:"assigneeId"`
	// Add and Remove change the tags; Set replaces them (undo).
	Add    []string  `json:"add"`
	Remove []string  `json:"remove"`
	Set    *[]string `json:"set"`
}

// BulkDone is a changed item and its state before, for the undo.
type BulkDone struct {
	Kind       domain.Kind     `json:"kind"`
	ID         string          `json:"id"`
	Workflow   domain.Workflow `json:"workflow"`
	AssigneeID *string         `json:"assigneeId"`
	Tags       []string        `json:"tags"`
}

// BulkFailure is an item that stayed as it was, and why.
type BulkFailure struct {
	Kind    domain.Kind `json:"kind"`
	ID      string      `json:"id"`
	Title   string      `json:"title"`
	Code    string      `json:"code"`
	Message string      `json:"message"`
}

// BulkResult reports every item; one that already is as asked is in
// neither list. Undo: the whole change can be taken back by this role.
type BulkResult struct {
	Done   []BulkDone    `json:"done"`
	Failed []BulkFailure `json:"failed"`
	Undo   bool          `json:"undo"`
	// Rest of a filter: one request changes MaxBulk items, the next takes
	// these. They are fixed now, for the change itself moves items out of it.
	Rest []domain.Ref `json:"rest,omitempty"`
}

// Bulk runs one action on several items. Every item goes through the same
// checks, audit and versions as a single change; an item that may not
// change does not stop the others.
func (s *Service) Bulk(ctx context.Context, p Principal, in BulkRequest) (BulkResult, error) {
	res := BulkResult{Done: []BulkDone{}, Failed: []BulkFailure{}, Undo: true}
	if err := s.contentOK(); err != nil {
		return res, err
	}
	if err := Require(p, ActEdit); err != nil {
		return res, err
	}
	all := in.Filter != nil || in.Library != nil
	if (len(in.Refs) == 0 && !all) || len(in.Refs) > MaxBulk {
		return res, ValidationError{fmt.Sprintf("at most %d items at once", MaxBulk)}
	}
	var one func(ref domain.Ref, doc ItemDoc) (changed bool, err error)
	switch in.Action {
	case BulkWorkflow:
		if !slices.Contains(domain.Workflows, in.To) {
			return res, ValidationError{"unknown workflow"}
		}
		one = func(ref domain.Ref, doc ItemDoc) (bool, error) {
			if doc.Workflow == in.To {
				return false, nil
			}
			if _, err := s.Transition(ctx, p, ref.Kind, ref.ID, in.To); err != nil {
				return false, err
			}
			if back, ok := TransitionAction(in.To, doc.Workflow); !ok || !Can(p.Role, back) {
				res.Undo = false
			}
			return true, nil
		}
	case BulkAssign:
		who, err := s.assignee(ctx, in.AssigneeID)
		if err != nil {
			return res, err
		}
		one = func(ref domain.Ref, doc ItemDoc) (bool, error) {
			return s.setWork(ctx, p, ref, doc, func(w *Work) { w.Assignee = who })
		}
	case BulkTags:
		add, err := normTags(in.Add)
		if err != nil {
			return res, err
		}
		if in.Set != nil {
			if add, err = normTags(*in.Set); err != nil {
				return res, err
			}
		}
		one = func(ref domain.Ref, doc ItemDoc) (bool, error) {
			return s.setWork(ctx, p, ref, doc, func(w *Work) {
				if in.Set != nil {
					w.Tags = nil
				}
				w.Tags = slices.DeleteFunc(slices.Clone(w.Tags), func(t string) bool { return slices.Contains(in.Remove, t) })
				for _, t := range add {
					if !slices.Contains(w.Tags, t) {
						w.Tags = append(w.Tags, t)
					}
				}
			})
		}
	case BulkTrash:
		if err := Require(p, ActTrash); err != nil {
			return res, err
		}
		one = func(ref domain.Ref, _ ItemDoc) (bool, error) { return true, s.Delete(ctx, p, ref.Kind, ref.ID) }
	case BulkRestore:
		if err := Require(p, ActTrash); err != nil {
			return res, err
		}
		one = func(ref domain.Ref, _ ItemDoc) (bool, error) {
			_, err := s.RestoreTrash(ctx, p, ref.Kind, ref.ID)
			return true, err
		}
	default:
		return res, ValidationError{"unknown action"}
	}

	// The role is checked by now, whatever is under the filter.
	if all {
		if len(in.Refs) > 0 || (in.Filter != nil && in.Library != nil) || in.Action == BulkRestore {
			return res, ValidationError{"either refs or a filter"}
		}
		var refs []domain.Ref
		var err error
		if in.Filter != nil {
			refs, err = s.refsOf(ctx, p, *in.Filter)
		} else {
			refs, err = s.libraryRefs(ctx, p, *in.Library)
		}
		if err != nil {
			return res, err
		}
		if len(refs) == 0 {
			return res, nil
		}
		in.Refs, res.Rest = firstRefs(refs)
	}
	for _, ref := range in.Refs {
		var doc ItemDoc
		err := error(nil)
		if in.Action != BulkRestore {
			if !slices.Contains(EditableKinds, ref.Kind) {
				err = ErrNotFound
			} else {
				doc, err = s.load(ctx, ref.Kind, ref.ID)
			}
		}
		changed := false
		if err == nil {
			changed, err = one(ref, doc)
		}
		if err != nil {
			f := BulkFailure{Kind: ref.Kind, ID: ref.ID, Title: ref.ID}
			if doc.ID != "" {
				f.Title = TitleOf(doc)
			}
			var ok bool
			if f.Code, f.Message, ok = itemError(err); !ok {
				return res, err
			}
			res.Failed = append(res.Failed, f)
			continue
		}
		if changed {
			d := BulkDone{Kind: ref.Kind, ID: ref.ID, Workflow: doc.Workflow, Tags: []string{}}
			if doc.Work != nil {
				if doc.Work.Assignee != nil {
					d.AssigneeID = &doc.Work.Assignee.ID
				}
				d.Tags = append(d.Tags, doc.Work.Tags...)
			}
			res.Done = append(res.Done, d)
		}
	}
	res.Undo = res.Undo && len(res.Done) > 0 && in.Action != BulkRestore
	return res, nil
}

// itemError is the code and message of an error that concerns one item of
// many; ok is false for a fault of the server.
func itemError(err error) (code, message string, ok bool) {
	var ve ValidationError
	switch {
	case errors.As(err, &ve):
		return "invalid", ve.Msg, true
	case errors.Is(err, ErrForbidden):
		return "forbidden", "", true
	case errors.Is(err, ErrNotFound):
		return "not_found", "", true
	case errors.Is(err, ErrStale):
		return "stale", "", true
	case errors.Is(err, ErrConflict):
		return "conflict", "", true
	}
	return "", "", false
}

// assignee resolves the editor an item is given to: active ones only.
func (s *Service) assignee(ctx context.Context, id *string) (*Person, error) {
	if id == nil {
		return nil, nil
	}
	if !uuidRe.MatchString(*id) {
		return nil, ValidationError{"unknown editor"}
	}
	u, err := s.acc.UserByID(ctx, *id)
	if errors.Is(err, ErrNotFound) || (err == nil && !u.Active) {
		return nil, ValidationError{"unknown editor"}
	}
	if err != nil {
		return nil, err
	}
	return &Person{ID: u.ID, Email: u.Email}, nil
}

// setWork changes the assignee or the tags of an item and audits it.
func (s *Service) setWork(ctx context.Context, p Principal, ref domain.Ref, doc ItemDoc, change func(*Work)) (bool, error) {
	if !CanEditKind(p.Role, ref.Kind) {
		return false, ErrForbidden
	}
	old := Work{}
	if doc.Work != nil {
		old = *doc.Work
	}
	w := Work{Assignee: old.Assignee, Tags: slices.Clone(old.Tags)}
	change(&w)
	if len(w.Tags) > maxTags {
		return false, ValidationError{fmt.Sprintf("tags: up to %d", maxTags)}
	}
	email := func(x *Person) any {
		if x == nil {
			return nil
		}
		return x.Email
	}
	action, diff := "", map[string]any{}
	if email(old.Assignee) != email(w.Assignee) {
		action, diff["assignee"] = "assigned", []any{email(old.Assignee), email(w.Assignee)}
	}
	if !slices.Equal(old.Tags, w.Tags) {
		action, diff["tags"] = "tags_updated", []any{strings.Join(old.Tags, ", "), strings.Join(w.Tags, ", ")}
	}
	if action == "" {
		return false, nil
	}
	if err := s.content.PutWork(ctx, ref.Kind, ref.ID, w); err != nil {
		return false, err
	}
	return true, s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: action,
		EntityKind: string(ref.Kind), EntityID: ref.ID, Diff: diff})
}

// normTags trims tags and drops empty and repeated ones. «,» and «;»
// separate tags in a CSV file.
func normTags(in []string) ([]string, error) {
	out := []string{}
	for _, t := range in {
		t = strings.Join(strings.Fields(search.NFC(t)), " ")
		if t == "" || slices.Contains(out, t) {
			continue
		}
		if utf8.RuneCountInString(t) > maxTagLen || strings.ContainsAny(t, "<>,;#") {
			return nil, ValidationError{fmt.Sprintf("tags: up to %d characters, no < > , ; #", maxTagLen)}
		}
		out = append(out, t)
	}
	return out, nil
}
