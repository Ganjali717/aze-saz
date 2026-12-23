package research

import (
	"context"
	"fmt"
	"strings"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// Lookup answers what the database already holds. The postgres adapter
// implements it for `api import`; tests use a fake.
type Lookup interface {
	// ExistingSlugs returns the stored slugs of the items of kind among ids.
	ExistingSlugs(ctx context.Context, kind domain.Kind, ids []string) (map[string]string, error)
	// SlugOwners returns, for the stored slugs among slugs, the id owning
	// each, keyed by the lower-cased slug.
	SlugOwners(ctx context.Context, kind domain.Kind, slugs []string) (map[string]string, error)
	// ExistingRefs returns which of refs are stored.
	ExistingRefs(ctx context.Context, refs []domain.Ref) (map[domain.Ref]bool, error)
}

type slugged struct {
	id   string
	slug *string
}

// sluggedItems lists the (id, slug) of every item of d that has a slug;
// sources are addressed by id and have none.
func sluggedItems(d *store.Dataset) map[domain.Kind][]slugged {
	out := map[domain.Kind][]slugged{}
	add := func(k domain.Kind, id string, slug *string) { out[k] = append(out[k], slugged{id, slug}) }
	for i := range d.Places {
		add(domain.KindPlace, d.Places[i].ID, &d.Places[i].Slug)
	}
	for i := range d.Ashiqs {
		add(domain.KindAshiq, d.Ashiqs[i].ID, &d.Ashiqs[i].Slug)
	}
	for i := range d.Havas {
		add(domain.KindHava, d.Havas[i].ID, &d.Havas[i].Slug)
	}
	for i := range d.Poems {
		add(domain.KindPoem, d.Poems[i].ID, &d.Poems[i].Slug)
	}
	for i := range d.Publications {
		add(domain.KindPublication, d.Publications[i].ID, &d.Publications[i].Slug)
	}
	for i := range d.Images {
		add(domain.KindImage, d.Images[i].ID, &d.Images[i].Slug)
	}
	for i := range d.Pages {
		add(domain.KindPage, d.Pages[i].ID, &d.Pages[i].Slug)
	}
	return out
}

// Reconcile adapts d to the database before the upsert:
//   - an item that already exists keeps its slug, so public URLs do not move
//     when a package renames it;
//   - a slug owned by another item (in the database or earlier in d) gets a
//     numeric suffix;
//   - relations whose ends exist neither in d nor in the database are
//     dropped (the foreign keys would reject them).
func Reconcile(ctx context.Context, d *store.Dataset, rep *Report, db Lookup) error {
	for kind, items := range sluggedItems(d) {
		ids := make([]string, len(items))
		for i, it := range items {
			ids[i] = it.id
		}
		existing, err := db.ExistingSlugs(ctx, kind, ids)
		if err != nil {
			return fmt.Errorf("%s slugs: %w", kind, err)
		}
		slugs := make([]string, 0, len(items))
		for _, it := range items {
			if s, ok := existing[it.id]; ok {
				*it.slug = s
			}
			slugs = append(slugs, *it.slug)
		}
		owners, err := db.SlugOwners(ctx, kind, slugs)
		if err != nil {
			return fmt.Errorf("%s slug owners: %w", kind, err)
		}
		taken := map[string]string{} // lower-cased slug → id, database and d
		for s, id := range owners {
			taken[s] = id
		}
		for _, it := range items {
			base := *it.slug
			for n := 2; ; n++ {
				owner, ok := taken[strings.ToLower(*it.slug)]
				if !ok && *it.slug != base {
					// A suffixed candidate may itself be stored already.
					more, err := db.SlugOwners(ctx, kind, []string{*it.slug})
					if err != nil {
						return fmt.Errorf("%s slug owners: %w", kind, err)
					}
					for s, id := range more {
						taken[s] = id
					}
					owner, ok = taken[strings.ToLower(*it.slug)]
				}
				if !ok || owner == it.id {
					break
				}
				*it.slug = fmt.Sprintf("%s-%d", base, n)
			}
			if *it.slug != base {
				rep.RenamedSlugs++
			}
			taken[strings.ToLower(*it.slug)] = it.id
		}
	}

	in := map[domain.Ref]bool{}
	for k, items := range sluggedItems(d) {
		for _, it := range items {
			in[domain.Ref{Kind: k, ID: it.id}] = true
		}
	}
	for _, s := range d.Sources {
		in[domain.Ref{Kind: domain.KindSource, ID: s.ID}] = true
	}
	var outside []domain.Ref
	seen := map[domain.Ref]bool{}
	for _, r := range d.Relations {
		for _, end := range []domain.Ref{r.From, r.To} {
			if !in[end] && !seen[end] {
				seen[end] = true
				outside = append(outside, end)
			}
		}
	}
	stored := map[domain.Ref]bool{}
	if len(outside) > 0 {
		var err error
		if stored, err = db.ExistingRefs(ctx, outside); err != nil {
			return fmt.Errorf("relation ends: %w", err)
		}
	}
	kept := d.Relations[:0]
	for _, r := range d.Relations {
		if (in[r.From] || stored[r.From]) && (in[r.To] || stored[r.To]) {
			kept = append(kept, r)
		} else {
			rep.MissingRelationEnds++
		}
	}
	d.Relations = kept
	rep.Relations = len(kept)
	return nil
}
