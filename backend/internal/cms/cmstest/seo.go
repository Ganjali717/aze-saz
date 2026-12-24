package cmstest

import (
	"context"
	"encoding/json"
	"sort"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

var _ cms.SEOStore = (*Repo)(nil)

func (r *Repo) SEO(_ context.Context, kind domain.Kind, id string) (cms.SEO, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.seo[hkey(kind, id)], nil
}

func (r *Repo) PutSEO(_ context.Context, kind domain.Kind, id string, s cms.SEO) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, ok := r.items[key(kind, id)]; !ok {
		return cms.ValidationError{Msg: "no such item"}
	}
	if s.Title == nil && s.Description == nil && s.OGImage == nil && !s.NoIndex {
		delete(r.seo, hkey(kind, id))
		return nil
	}
	r.seo[hkey(kind, id)] = s
	return nil
}

func (r *Repo) AllSEO(_ context.Context) ([]cms.SEOEntry, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var out []cms.SEOEntry
	for _, d := range r.items {
		if s, ok := r.seo[hkey(d.Kind, d.ID)]; ok {
			out = append(out, cms.SEOEntry{Kind: d.Kind, ID: d.ID, Slug: slugOf(d), SEO: s})
		}
	}
	return out, nil
}

func (r *Repo) Redirects(_ context.Context) ([]cms.Redirect, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := []cms.Redirect{}
	for _, x := range r.redirects {
		out = append(out, x)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].From < out[j].From })
	return out, nil
}

// RedirectPage implements cms.SEOStore (pages are tested on PostgreSQL).
func (r *Repo) RedirectPage(ctx context.Context, _ cms.Paging) ([]cms.Redirect, error) {
	return r.Redirects(ctx)
}

// CountRedirects implements cms.SEOStore.
func (r *Repo) CountRedirects(ctx context.Context) (int, error) {
	all, err := r.Redirects(ctx)
	return len(all), err
}

func (r *Repo) AddRedirect(_ context.Context, x cms.Redirect) (int64, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if old, ok := r.redirects[x.From]; ok {
		x.ID = old.ID
	} else {
		r.nextID++
		x.ID = int64(r.nextID)
	}
	r.redirects[x.From] = x
	return x.ID, nil
}

func (r *Repo) DeleteRedirect(_ context.Context, id int64) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for k, x := range r.redirects {
		if x.ID == id {
			delete(r.redirects, k)
			return nil
		}
	}
	return cms.ErrNotFound
}

func slugOf(d cms.ItemDoc) string {
	var f struct {
		Slug string `json:"slug"`
	}
	_ = json.Unmarshal(d.Fields, &f)
	return f.Slug
}
