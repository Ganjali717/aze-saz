package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres/db"
)

var _ cms.LineageStore = (*CMS)(nil)

// LineageAshiqs implements cms.LineageStore.
func (c *CMS) LineageAshiqs(ctx context.Context) ([]cms.LineageAshiq, error) {
	rows, err := c.q.LineageAshiqs(ctx)
	out := make([]cms.LineageAshiq, len(rows))
	for i, r := range rows {
		out[i] = cms.LineageAshiq{ID: r.ID, Slug: r.Slug, Name: r.DisplayName, Glyph: r.Glyph, Period: r.Period, Place: r.Place,
			BirthYear: toInt(r.BirthYear), DeathYear: toInt(r.DeathYear), Workflow: domain.Workflow(r.Workflow), Bio: r.Bio, SourceIDs: r.SourceIds}
	}
	return out, err
}

// LineageRelations implements cms.LineageStore.
func (c *CMS) LineageRelations(ctx context.Context) ([]domain.Relation, error) {
	types := make([]string, len(cms.LineageTypes))
	for i, t := range cms.LineageTypes {
		types[i] = string(t)
	}
	rows, err := c.q.Relations(ctx, db.RelationsParams{Types: types})
	out := make([]domain.Relation, len(rows))
	for i, r := range rows {
		out[i] = relationOf(r)
	}
	return out, err
}

// LineageDrafts implements cms.LineageStore.
func (c *CMS) LineageDrafts(ctx context.Context) ([]cms.LineageLink, error) {
	rows, err := c.q.LineageDrafts(ctx)
	out := make([]cms.LineageLink, len(rows))
	for i, r := range rows {
		out[i] = cms.LineageLink{ID: r.ID, RelationID: r.RelationID, State: r.State, Type: domain.RelationType(r.Type), From: r.FromID, To: r.ToID,
			SourceID: r.SourceID, Page: r.Page, Status: domain.SourceStatus(r.Status), Note: r.Note, Years: r.Years, Snippet: r.Snippet, ActorEmail: r.ActorEmail}
	}
	return out, err
}

func uuidOK(id string) bool {
	var u pgtype.UUID
	return u.Scan(id) == nil
}

// PutLineageDraft implements cms.LineageStore.
func (c *CMS) PutLineageDraft(ctx context.Context, l cms.LineageLink, at time.Time) (string, error) {
	if l.ID != "" && !uuidOK(l.ID) {
		return "", cms.ErrNotFound
	}
	var relation *string
	if l.RelationID != "" {
		relation = &l.RelationID
	}
	id := l.ID
	err := pgx.BeginFunc(ctx, c.pool, func(tx pgx.Tx) error {
		q := db.New(tx)
		if err := q.ClearLineageDrafts(ctx, db.ClearLineageDraftsParams{ID: l.ID, Type: string(l.Type), FromID: l.From, ToID: l.To, RelationID: relation}); err != nil {
			return err
		}
		if l.ID == "" {
			var err error
			id, err = q.AddLineageDraft(ctx, db.AddLineageDraftParams{State: l.State, RelationID: relation, Type: string(l.Type), FromID: l.From, ToID: l.To,
				SourceID: l.SourceID, Page: l.Page, Status: string(l.Status), Note: l.Note, Years: l.Years, Snippet: l.Snippet, ActorEmail: l.ActorEmail, UpdatedAt: at})
			return conflict(err)
		}
		n, err := q.SetLineageDraft(ctx, db.SetLineageDraftParams{ID: l.ID, State: l.State, RelationID: relation, Type: string(l.Type), FromID: l.From, ToID: l.To,
			SourceID: l.SourceID, Page: l.Page, Status: string(l.Status), Note: l.Note, Years: l.Years, Snippet: l.Snippet, ActorEmail: l.ActorEmail, UpdatedAt: at})
		if err == nil && n == 0 {
			return cms.ErrNotFound
		}
		return conflict(err)
	})
	return id, err
}

// DropLineageDraft implements cms.LineageStore.
func (c *CMS) DropLineageDraft(ctx context.Context, id string) error {
	if !uuidOK(id) {
		return cms.ErrNotFound
	}
	n, err := c.q.DropLineageDraft(ctx, id)
	if err == nil && n == 0 {
		return cms.ErrNotFound
	}
	return err
}

// LineagePins implements cms.LineageStore.
func (c *CMS) LineagePins(ctx context.Context, live bool) (map[string]float64, error) {
	rows, err := c.q.LineagePins(ctx, live)
	out := make(map[string]float64, len(rows))
	for _, r := range rows {
		out[r.AshiqID] = r.Row
	}
	return out, err
}

func putPins(ctx context.Context, q *db.Queries, live bool, pins map[string]float64) error {
	if err := q.ClearLineagePins(ctx, live); err != nil {
		return err
	}
	for id, row := range pins {
		if err := q.AddLineagePin(ctx, db.AddLineagePinParams{AshiqID: id, Live: live, Row: row}); err != nil {
			return conflict(err)
		}
	}
	return nil
}

// PutLineagePins implements cms.LineageStore.
func (c *CMS) PutLineagePins(ctx context.Context, pins map[string]float64) error {
	return pgx.BeginFunc(ctx, c.pool, func(tx pgx.Tx) error { return putPins(ctx, db.New(tx), false, pins) })
}

// PublishLineage implements cms.LineageStore.
func (c *CMS) PublishLineage(ctx context.Context, put []domain.Relation, remove, drafts []string, touched []domain.Ref, v cms.LineageState, actor string, at time.Time) (int, error) {
	state, err := json.Marshal(v)
	if err != nil {
		return 0, err
	}
	var n int32
	err = pgx.BeginFunc(ctx, c.pool, func(tx pgx.Tx) error {
		q := db.New(tx)
		for _, id := range remove {
			if _, err := q.DeleteRelation(ctx, id); err != nil {
				return err
			}
		}
		for _, r := range put {
			if err := q.UpsertRelation(ctx, db.UpsertRelationParams{
				ID: r.ID, Type: string(r.Type), FromKind: string(r.From.Kind), FromID: r.From.ID, ToKind: string(r.To.Kind), ToID: r.To.ID,
				SourceID: r.SourceID, Status: string(r.Status), Note: r.Note, Page: r.Page, Years: r.Years,
			}); err != nil {
				return conflict(fmt.Errorf("relation %s: %w", r.ID, err))
			}
		}
		for _, id := range drafts {
			// Somebody took it away a moment ago: what was looked at is no
			// longer what would go out.
			if k, err := q.DropLineageDraft(ctx, id); err != nil || k == 0 {
				if err == nil {
					err = cms.ErrStale
				}
				return err
			}
		}
		if err := putPins(ctx, q, true, v.Pins); err != nil {
			return err
		}
		for _, ref := range touched {
			if err := q.BumpItemRev(ctx, db.BumpItemRevParams{Kind: string(ref.Kind), ID: ref.ID}); err != nil {
				return err
			}
		}
		var err error
		n, err = q.AddLineageVersion(ctx, db.AddLineageVersionParams{State: state, ActorEmail: actor, PublishedAt: at})
		return conflict(err)
	})
	return int(n), err
}

// LineageVersions implements cms.LineageStore.
func (c *CMS) LineageVersions(ctx context.Context) ([]cms.LineageVersion, error) {
	rows, err := c.q.LineageVersions(ctx)
	out := make([]cms.LineageVersion, len(rows))
	for i, r := range rows {
		out[i] = cms.LineageVersion{N: int(r.N), Links: int(r.Links), ActorEmail: r.ActorEmail, At: r.PublishedAt.UTC()}
	}
	return out, err
}

// LineageVersion implements cms.LineageStore.
func (c *CMS) LineageVersion(ctx context.Context, n int) (cms.LineageState, error) {
	var v cms.LineageState
	if n < 1 || n > 1<<30 {
		return v, cms.ErrNotFound
	}
	raw, err := c.q.LineageVersion(ctx, int32(n)) // #nosec G115 -- range checked above
	if err != nil {
		return v, notFound(err)
	}
	return v, json.Unmarshal(raw, &v)
}
