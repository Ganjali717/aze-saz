package cms

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

const maxWeeksAhead = 52

// PinAshiqWeek gives a week (its Monday) to an ashiq; "" gives the week back
// to the rotation. Past weeks are history.
func (s *Service) PinAshiqWeek(ctx context.Context, p Principal, week, ashiqID string) error {
	if err := s.contentOK(); err != nil {
		return err
	}
	if err := Require(p, ActFeatured); err != nil {
		return err
	}
	at, err := time.Parse(time.DateOnly, week)
	this, _ := time.Parse(time.DateOnly, domain.WeekOf(s.now()))
	if err != nil || at.Weekday() != time.Monday || at.Before(this) || at.After(this.AddDate(0, 0, 7*maxWeeksAhead)) {
		return ValidationError{"week must be a Monday from this week on"}
	}
	if ashiqID != "" {
		if err := s.ashiqsExist(ctx, []string{ashiqID}); err != nil {
			return err
		}
	}
	old, err := s.content.AshiqWeeks(ctx)
	if err != nil {
		return err
	}
	was := ""
	for _, w := range old.Weeks {
		if w.Week == week && w.Pinned {
			was = w.AshiqID
		}
	}
	if err := s.content.PinAshiqWeek(ctx, week, ashiqID); err != nil {
		return err
	}
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "week_pinned",
		EntityKind: "featured", EntityID: week, Diff: map[string]any{"ashiq": []any{was, ashiqID}}})
}

// ExcludeFromWeeks replaces the ashiqs that the rotation passes over.
func (s *Service) ExcludeFromWeeks(ctx context.Context, p Principal, ids []string) error {
	if err := s.contentOK(); err != nil {
		return err
	}
	if err := Require(p, ActFeatured); err != nil {
		return err
	}
	if len(ids) > 500 {
		return ValidationError{"at most 500 ashiqs"}
	}
	old, err := s.content.AshiqWeeks(ctx)
	if err != nil {
		return err
	}
	// One that was deleted since must not keep the rest from being saved.
	if err := s.ashiqsExist(ctx, slices.DeleteFunc(slices.Clone(ids), func(id string) bool { return slices.Contains(old.Excluded, id) })); err != nil {
		return err
	}
	ids = slices.Compact(slices.Sorted(slices.Values(ids)))
	if err := s.content.SetAshiqWeekExcluded(ctx, ids); err != nil {
		return err
	}
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "week_excluded",
		EntityKind: "featured", EntityID: "ashiq-week", Diff: map[string]any{"excluded": []any{old.Excluded, ids}}})
}

func (s *Service) ashiqsExist(ctx context.Context, ids []string) error {
	refs := make([]domain.Ref, len(ids))
	for i, id := range ids {
		refs[i] = domain.Ref{Kind: domain.KindAshiq, ID: id}
	}
	exists, err := s.content.Exists(ctx, refs)
	if err != nil {
		return err
	}
	for _, r := range refs {
		if !exists[r] {
			return ValidationError{fmt.Sprintf("no %s with id %s", r.Kind, r.ID)}
		}
	}
	return nil
}
