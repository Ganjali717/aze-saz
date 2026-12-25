package postgres

import (
	"cmp"
	"context"
	"errors"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres/db"
)

func kindStrings(ks []domain.Kind) []string {
	out := make([]string, len(ks))
	for i, k := range ks {
		out[i] = string(k)
	}
	return out
}

func person(id, email *string) *cms.Person {
	if id == nil {
		return nil
	}
	return &cms.Person{ID: *id, Email: deref(email)}
}

// List implements cms.Content.
func (c *CMS) List(ctx context.Context, p cms.ListParams) (cms.ItemPage, error) {
	params := db.CMSItemsParams{Kind: string(p.Kind), Kinds: kindStrings(p.Kinds), Workflow: string(p.Workflow), Assignee: p.Assignee,
		Source: p.Source, Tag: p.Tag, NoText: p.NoText, Patterns: likeWords(p.Text), ByTitle: p.ByTitle, Lim: int32(p.Limit + 1), Off: int32(p.Offset)} // #nosec G115 -- bounded by the service
	if a := p.After; a != nil {
		params.AfterAt, params.AfterKey, params.AfterKind, params.AfterID = a.At, a.Key, string(a.Kind), a.ID
	}
	if !p.StageBefore.IsZero() {
		params.StageBefore = &p.StageBefore
	}
	rows, err := c.q.CMSItems(ctx, params)
	if err != nil {
		return cms.ItemPage{}, err
	}
	var out cms.ItemPage
	if len(rows) > p.Limit {
		rows = rows[:p.Limit]
		l := rows[len(rows)-1]
		out.Next = &cms.ListCursor{At: l.UpdatedAt, Key: l.SortKey, Kind: domain.Kind(l.Kind), ID: l.ID}
	}
	out.Items = make([]cms.ItemSummary, len(rows))
	for i, r := range rows {
		out.Items[i] = cms.ItemSummary{Kind: domain.Kind(r.Kind), ID: r.ID, Slug: r.Slug, Workflow: domain.Workflow(r.Workflow),
			SourceStatus: domain.SourceStatus(r.SourceStatus), Rights: domain.Rights(r.Rights), IsSample: r.IsSample, UpdatedAt: r.UpdatedAt,
			StageAt: r.StageAt, Assignee: person(r.AssigneeID, r.AssigneeEmail), Tags: nonNil(r.Tags)}
	}
	if p.RefsOnly {
		return out, nil
	}
	if err := c.fill(ctx, out.Items); err != nil {
		return cms.ItemPage{}, err
	}
	if p.After != nil {
		return out, nil
	}
	counts, err := c.q.CMSItemCounts(ctx, db.CMSItemCountsParams{Kinds: params.Kinds, Workflow: params.Workflow, Assignee: params.Assignee,
		Source: params.Source, Tag: params.Tag, NoText: params.NoText, Patterns: params.Patterns, StageBefore: params.StageBefore})
	if err != nil {
		return cms.ItemPage{}, err
	}
	out.Counts = map[domain.Kind]int{}
	for _, r := range counts {
		out.Counts[domain.Kind(r.Kind)] = int(r.N)
	}
	return out, nil
}

// PublishedSince implements cms.Content.
func (c *CMS) PublishedSince(ctx context.Context, at time.Time) (int, error) {
	n, err := c.q.PublishedSince(ctx, at)
	return int(n), err
}

// Search implements cms.Content.
func (c *CMS) Search(ctx context.Context, folded string, ks []domain.Kind, limit int) ([]cms.ItemSummary, error) {
	rows, err := c.q.CMSSearch(ctx, db.CMSSearchParams{Kinds: kindStrings(ks), Patterns: likeWords(folded), Q: folded, Lim: int32(limit)}) // #nosec G115 -- a small constant
	if err != nil {
		return nil, err
	}
	out := make([]cms.ItemSummary, len(rows))
	for i, r := range rows {
		out[i] = cms.ItemSummary{Kind: domain.Kind(r.Kind), ID: r.ID, Slug: r.Slug, Workflow: domain.Workflow(r.Workflow),
			SourceStatus: domain.SourceStatus(r.SourceStatus), Rights: domain.Rights(r.Rights), IsSample: r.IsSample, UpdatedAt: r.UpdatedAt, Tags: []string{}}
	}
	return out, c.fill(ctx, out)
}

// fill adds what lives in the kinds' own tables (title, details,
// completeness): a few queries per kind, however many rows.
func (c *CMS) fill(ctx context.Context, items []cms.ItemSummary) error {
	byKind := map[domain.Kind][]string{}
	for _, it := range items {
		byKind[it.Kind] = append(byKind[it.Kind], it.ID)
	}
	fields := map[domain.Ref]loaded{}
	for k, ids := range byKind {
		ops, ok := kinds[k]
		if !ok {
			continue
		}
		rows, err := ops.many(ctx, c.store, ids)
		if err != nil {
			return err
		}
		for _, l := range rows {
			id, _ := l.fields["id"].(string)
			fields[domain.Ref{Kind: k, ID: id}] = l
		}
	}
	authors := map[string]string{}
	if ids := byKind[domain.KindPoem]; len(ids) > 0 {
		rows, err := c.q.PoemAuthors(ctx, ids)
		if err != nil {
			return err
		}
		for _, r := range rows {
			if authors[r.PoemID] == "" {
				authors[r.PoemID] = r.Name
			}
		}
	}
	var withFile []string
	failed := map[string]string{}
	if ids := byKind[domain.KindMedia]; len(ids) > 0 {
		var err error
		if withFile, err = c.q.MediaWithFile(ctx, ids); err != nil {
			return err
		}
		rows, err := c.q.FailedMediaJobs(ctx, ids)
		if err != nil {
			return err
		}
		for _, r := range rows {
			failed[r.MediaID] = cmp.Or(r.Error, "failed")
		}
	}
	for i := range items {
		it := &items[i]
		l := fields[domain.Ref{Kind: it.Kind, ID: it.ID}]
		str := func(k string) string { v, _ := l.fields[k].(string); return v }
		it.Fields, it.SourceIDs, it.Unknown = l.fields, l.ed.SourceIDs, l.ed.Unknown
		it.Title = cms.TitleOfFields(l.fields)
		it.Readiness = cms.Check(it.Kind, l.fields, cms.Facts{Rights: it.Rights, Sources: len(l.ed.SourceIDs), Unknown: l.ed.Unknown,
			HasFile: slices.Contains(withFile, it.ID), HasAuthor: authors[it.ID] != ""})
		switch it.Kind {
		case domain.KindPoem:
			it.Detail = cms.Detail{Author: authors[it.ID], Genre: str("genre")}
		case domain.KindPlace:
			it.Detail = cms.Detail{Level: str("level")}
		case domain.KindMedia:
			sec, _ := l.fields["durationSec"].(float64)
			it.Detail = cms.Detail{MediaKind: str("kind"), DurationSec: int(sec), YouTube: l.fields["youtube"] != nil, FileError: failed[it.ID]}
		}
	}
	return nil
}

// Work implements cms.Content.
func (c *CMS) Work(ctx context.Context, kind domain.Kind, id string) (cms.Work, error) {
	r, err := c.q.ItemWork(ctx, db.ItemWorkParams{Kind: string(kind), ID: id})
	if errors.Is(err, pgx.ErrNoRows) {
		return cms.Work{Tags: []string{}}, nil
	}
	if err != nil {
		return cms.Work{}, err
	}
	return cms.Work{Assignee: person(r.AssigneeID, r.AssigneeEmail), Tags: nonNil(r.Tags)}, nil
}

// PutWork implements cms.Content.
func (c *CMS) PutWork(ctx context.Context, kind domain.Kind, id string, w cms.Work) error {
	p := db.PutItemWorkParams{Kind: string(kind), ID: id, Tags: nonNil(w.Tags)}
	if w.Assignee != nil {
		// An editor who is gone (an item back from the trash) is left out.
		if _, err := c.UserByID(ctx, w.Assignee.ID); err == nil {
			p.AssigneeID = &w.Assignee.ID
		} else if !errors.Is(err, cms.ErrNotFound) {
			return err
		}
	}
	return conflict(c.q.PutItemWork(ctx, p))
}

// Tags implements cms.Content.
func (c *CMS) Tags(ctx context.Context) ([]string, error) { return c.q.ItemTags(ctx) }

var _ cms.Views = (*CMS)(nil)

// Views implements cms.Views.
func (c *CMS) Views(ctx context.Context, userID string) ([]cms.View, error) {
	rows, err := c.q.Views(ctx, userID)
	if err != nil {
		return nil, err
	}
	out := make([]cms.View, len(rows))
	for i, r := range rows {
		out[i] = cms.View{ID: r.ID, Name: r.Name, Query: r.Query}
	}
	return out, nil
}

// AddView implements cms.Views.
func (c *CMS) AddView(ctx context.Context, userID string, v cms.View) (string, error) {
	id, err := c.q.AddView(ctx, db.AddViewParams{UserID: userID, Name: v.Name, Query: v.Query})
	return id, conflict(err)
}

// DeleteView implements cms.Views.
func (c *CMS) DeleteView(ctx context.Context, userID, id string) error {
	n, err := c.q.DeleteView(ctx, db.DeleteViewParams{ID: id, UserID: userID})
	if err == nil && n == 0 {
		return cms.ErrNotFound
	}
	return err
}
