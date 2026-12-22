package research

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"sort"
	"strings"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// ItemState is what the database says about an item the import would write.
type ItemState struct {
	Workflow domain.Workflow
	// Edited: an editor has changed the item in the CMS (it has versions).
	Edited bool
	// Trashed: an editor deleted it; it waits in the trash.
	Trashed bool
}

// StateLookup answers, for the items of a research import, whether people
// have touched them, and gives the stored version of an edited item.
type StateLookup interface {
	ItemStates(ctx context.Context, refs []domain.Ref) (map[domain.Ref]ItemState, error)
	// StoredJSON returns the stored items of kind as their public JSON.
	StoredJSON(ctx context.Context, kind domain.Kind, ids []string) (map[string]json.RawMessage, error)
}

// Kept is an item the import left as the editors made it.
type Kept struct {
	Ref    domain.Ref
	Reason string   // "edited" or "trashed"
	Fields []string // research fields that differ from the stored version
}

func (k Kept) String() string {
	if k.Reason == "trashed" {
		return fmt.Sprintf("%s/%s: deleted by an editor (in the trash), not recreated", k.Ref.Kind, k.Ref.ID)
	}
	if len(k.Fields) == 0 {
		return fmt.Sprintf("%s/%s: changed by an editor, research version is the same", k.Ref.Kind, k.Ref.ID)
	}
	return fmt.Sprintf("%s/%s: changed by an editor, research version differs: %s", k.Ref.Kind, k.Ref.ID, strings.Join(k.Fields, ", "))
}

// KeepEditorChanges applies the import rule (EM 22.12) to d before the
// upsert: missing items are created; an item is updated from research only
// while no editor has touched it; an edited or deleted item is left out and
// reported with the fields where research differs. The import never changes
// the workflow of a stored item. Relations from a left-out item, and to a
// deleted one, are left out too: the editors own them.
func KeepEditorChanges(ctx context.Context, d *store.Dataset, db StateLookup) ([]Kept, error) {
	var refs []domain.Ref
	each(d, func(r domain.Ref, _ *domain.Editorial, _ any) { refs = append(refs, r) })
	states, err := db.ItemStates(ctx, refs)
	if err != nil {
		return nil, err
	}
	skip := map[domain.Ref]bool{}
	var kept []Kept
	edited := map[domain.Kind][]string{}
	each(d, func(r domain.Ref, e *domain.Editorial, _ any) {
		st, ok := states[r]
		switch {
		case !ok:
			return // new: created as a draft
		case st.Trashed:
			skip[r] = true
			kept = append(kept, Kept{Ref: r, Reason: "trashed"})
		case st.Edited:
			skip[r] = true
			edited[r.Kind] = append(edited[r.Kind], r.ID)
		default:
			e.Workflow = st.Workflow // untouched: updated, status kept
		}
	})
	for kind, ids := range edited {
		stored, err := db.StoredJSON(ctx, kind, ids)
		if err != nil {
			return nil, err
		}
		each(d, func(r domain.Ref, _ *domain.Editorial, item any) {
			if r.Kind != kind || !slices.Contains(ids, r.ID) {
				return
			}
			kept = append(kept, Kept{Ref: r, Reason: "edited", Fields: diffFields(item, stored[r.ID])})
		})
	}
	sort.Slice(kept, func(i, j int) bool {
		if kept[i].Ref.Kind != kept[j].Ref.Kind {
			return kept[i].Ref.Kind < kept[j].Ref.Kind
		}
		return kept[i].Ref.ID < kept[j].Ref.ID
	})
	if len(skip) == 0 {
		return kept, nil
	}
	drop(d, skip)
	rels := d.Relations[:0]
	for _, r := range d.Relations {
		if skip[r.From] || (skip[r.To] && states[r.To].Trashed) {
			continue
		}
		rels = append(rels, r)
	}
	d.Relations = rels
	return kept, nil
}

// diffFields names the top-level JSON fields where research and the stored
// item differ. Bookkeeping fields are not compared.
func diffFields(item any, stored json.RawMessage) []string {
	var a, b map[string]json.RawMessage
	raw, err := json.Marshal(item)
	if err != nil || json.Unmarshal(raw, &a) != nil {
		return nil
	}
	if len(stored) == 0 || json.Unmarshal(stored, &b) != nil {
		return []string{"(stored version unreadable)"}
	}
	ignore := map[string]bool{"updatedAt": true, "isDraft": true, "files": true, "sortKey": true}
	var out []string
	for k, v := range a {
		if ignore[k] {
			continue
		}
		if !jsonEqual(v, b[k]) {
			out = append(out, k)
		}
	}
	sort.Strings(out)
	return out
}

func jsonEqual(a, b json.RawMessage) bool {
	var x, y any
	if len(a) == 0 {
		a = json.RawMessage("null")
	}
	if len(b) == 0 {
		b = json.RawMessage("null")
	}
	if json.Unmarshal(a, &x) != nil || json.Unmarshal(b, &y) != nil {
		return false
	}
	nx, _ := json.Marshal(x)
	ny, _ := json.Marshal(y)
	return string(nx) == string(ny)
}

// each visits every item of d with its editorial block.
func each(d *store.Dataset, f func(domain.Ref, *domain.Editorial, any)) {
	visit := func(k domain.Kind, id string, e *domain.Editorial, item any) {
		f(domain.Ref{Kind: k, ID: id}, e, item)
	}
	for i := range d.Places {
		visit(domain.KindPlace, d.Places[i].ID, &d.Places[i].Editorial, d.Places[i])
	}
	for i := range d.Ashiqs {
		visit(domain.KindAshiq, d.Ashiqs[i].ID, &d.Ashiqs[i].Editorial, d.Ashiqs[i])
	}
	for i := range d.Havas {
		visit(domain.KindHava, d.Havas[i].ID, &d.Havas[i].Editorial, d.Havas[i])
	}
	for i := range d.Poems {
		visit(domain.KindPoem, d.Poems[i].ID, &d.Poems[i].Editorial, d.Poems[i])
	}
	for i := range d.Publications {
		visit(domain.KindPublication, d.Publications[i].ID, &d.Publications[i].Editorial, d.Publications[i])
	}
	for i := range d.Media {
		visit(domain.KindMedia, d.Media[i].ID, &d.Media[i].Editorial, d.Media[i])
	}
	for i := range d.Sources {
		visit(domain.KindSource, d.Sources[i].ID, &d.Sources[i].Editorial, d.Sources[i])
	}
	for i := range d.Images {
		visit(domain.KindImage, d.Images[i].ID, &d.Images[i].Editorial, d.Images[i])
	}
	for i := range d.Pages {
		visit(domain.KindPage, d.Pages[i].ID, &d.Pages[i].Editorial, d.Pages[i])
	}
}

func filter[T any](xs []T, kind domain.Kind, id func(T) string, skip map[domain.Ref]bool) []T {
	out := xs[:0]
	for _, x := range xs {
		if !skip[domain.Ref{Kind: kind, ID: id(x)}] {
			out = append(out, x)
		}
	}
	return out
}

// drop removes the skipped items from d.
func drop(d *store.Dataset, skip map[domain.Ref]bool) {
	d.Places = filter(d.Places, domain.KindPlace, func(x domain.Place) string { return x.ID }, skip)
	d.Ashiqs = filter(d.Ashiqs, domain.KindAshiq, func(x domain.Ashiq) string { return x.ID }, skip)
	d.Havas = filter(d.Havas, domain.KindHava, func(x domain.Hava) string { return x.ID }, skip)
	d.Poems = filter(d.Poems, domain.KindPoem, func(x domain.Poem) string { return x.ID }, skip)
	d.Publications = filter(d.Publications, domain.KindPublication, func(x domain.Publication) string { return x.ID }, skip)
	d.Media = filter(d.Media, domain.KindMedia, func(x domain.MediaAsset) string { return x.ID }, skip)
	d.Sources = filter(d.Sources, domain.KindSource, func(x domain.Source) string { return x.ID }, skip)
	d.Images = filter(d.Images, domain.KindImage, func(x domain.Image) string { return x.ID }, skip)
	d.Pages = filter(d.Pages, domain.KindPage, func(x domain.Page) string { return x.ID }, skip)
}
