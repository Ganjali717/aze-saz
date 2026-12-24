package cmstest

import (
	"context"
	"slices"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

func hkey(kind domain.Kind, id string) string { return string(kind) + "/" + id }

// copyDoc stores documents by value through JSON, as the database does.
func copyDoc(d cms.ItemDoc) *cms.ItemDoc {
	b, err := cms.EncodeDoc(d)
	if err != nil {
		panic(err)
	}
	out, err := cms.DocFromJSON(b)
	if err != nil {
		panic(err)
	}
	return out
}

func (r *Repo) AddVersion(_ context.Context, doc cms.ItemDoc, action, actor string, at time.Time) (int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	k := hkey(doc.Kind, doc.ID)
	n := len(r.versions[k]) + 1
	r.versions[k] = append(r.versions[k], cms.Version{N: n, Action: action, ActorEmail: actor, SavedAt: at, Doc: copyDoc(doc)})
	return n, nil
}

// AmendVersion implements cms.History.
func (r *Repo) AmendVersion(_ context.Context, doc cms.ItemDoc, action, actor string, since time.Time) (bool, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	vs := r.versions[hkey(doc.Kind, doc.ID)]
	if len(vs) == 0 {
		return false, nil
	}
	v := &vs[len(vs)-1]
	if v.Action != action || v.ActorEmail != actor || !v.SavedAt.After(since) {
		return false, nil
	}
	v.Doc = copyDoc(doc)
	return true, nil
}

func (r *Repo) Versions(_ context.Context, kind domain.Kind, id string) ([]cms.Version, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	vs := r.versions[hkey(kind, id)]
	out := make([]cms.Version, 0, len(vs))
	for i := len(vs) - 1; i >= 0; i-- {
		v := vs[i]
		v.Doc = nil
		out = append(out, v)
	}
	return out, nil
}

func (r *Repo) Version(_ context.Context, kind domain.Kind, id string, n int) (cms.Version, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	vs := r.versions[hkey(kind, id)]
	if n < 1 || n > len(vs) {
		return cms.Version{}, cms.ErrNotFound
	}
	v := vs[n-1]
	v.Doc = copyDoc(*v.Doc)
	return v, nil
}

func (r *Repo) DeleteVersions(_ context.Context, kind domain.Kind, id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.versions, hkey(kind, id))
	return nil
}

func (r *Repo) PutTrash(_ context.Context, e cms.TrashEntry) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	e.Doc = copyDoc(*e.Doc)
	r.trash[hkey(e.Kind, e.ID)] = e
	return nil
}

// CountTrash implements cms.History.
func (r *Repo) CountTrash(context.Context) (int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return len(r.trash), nil
}

// OldTrash implements cms.History.
func (r *Repo) OldTrash(ctx context.Context, before time.Time) ([]cms.TrashEntry, error) {
	all, err := r.TrashList(ctx, cms.Paging{})
	return slices.DeleteFunc(all, func(e cms.TrashEntry) bool { return e.DeletedAt.After(before) }), err
}

func (r *Repo) TrashList(_ context.Context, _ cms.Paging) ([]cms.TrashEntry, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := []cms.TrashEntry{}
	for _, e := range r.trash {
		e.Doc = nil
		out = append(out, e)
	}
	sortTrash(out)
	return out, nil
}

func sortTrash(es []cms.TrashEntry) {
	for i := 1; i < len(es); i++ {
		for j := i; j > 0 && es[j].DeletedAt.After(es[j-1].DeletedAt); j-- {
			es[j], es[j-1] = es[j-1], es[j]
		}
	}
}

func (r *Repo) TrashGet(_ context.Context, kind domain.Kind, id string) (cms.TrashEntry, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	e, ok := r.trash[hkey(kind, id)]
	if !ok {
		return cms.TrashEntry{}, cms.ErrNotFound
	}
	e.Doc = copyDoc(*e.Doc)
	return e, nil
}

func (r *Repo) TrashRemove(_ context.Context, kind domain.Kind, id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, ok := r.trash[hkey(kind, id)]; !ok {
		return cms.ErrNotFound
	}
	delete(r.trash, hkey(kind, id))
	return nil
}
