package postgres_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
	"github.com/Ganjali717/aze-saz/backend/internal/store/storetest"
)

// Who may choose the ashiq of the week, for which week, and that a pin holds
// against the rotation.
func TestAshiqWeeks(t *testing.T) {
	svc, repo := cmsService(t)
	now := time.Date(2026, 12, 25, 9, 0, 0, 0, time.UTC)
	ctx := context.Background()
	uid, err := repo.CreateUser(ctx, "boss@test.az", "$argon2id$x", []byte("x"), cms.RoleSuperAdmin)
	if err != nil {
		t.Fatal(err)
	}
	boss := cms.Principal{UserID: uid, Email: "boss@test.az", Role: cms.RoleSuperAdmin}
	doc, err := svc.Save(ctx, boss, cms.ItemDoc{Kind: domain.KindAshiq, Editorial: cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, SourceIDs: []string{}},
		Fields: []byte(`{"slug":"hefte","displayName":"Aşıq Həftə","name":"Həftə","role":"ustad"}`)}, true)
	if err != nil {
		t.Fatal(err)
	}
	svc.SetClock(func() time.Time { return now })
	for _, week := range []string{"2026-12-14", "2026-12-22", "sabah", "2030-01-07"} {
		if err := svc.PinAshiqWeek(ctx, boss, week, doc.ID); !errors.As(err, new(cms.ValidationError)) {
			t.Errorf("%s: %v", week, err)
		}
	}
	if err := svc.PinAshiqWeek(ctx, boss, "2026-12-28", "yox"); !errors.As(err, new(cms.ValidationError)) {
		t.Errorf("an ashiq that is not there: %v", err)
	}
	if err := svc.PinAshiqWeek(ctx, cms.Principal{UserID: uid, Role: cms.RoleMediaArchivist}, "2026-12-28", doc.ID); !errors.Is(err, cms.ErrForbidden) {
		t.Errorf("a viewer: %v", err)
	}
	if err := svc.PinAshiqWeek(ctx, boss, "2026-12-28", doc.ID); err != nil {
		t.Fatal(err)
	}
	weeks := func() domain.AshiqWeeks {
		t.Helper()
		w, err := repo.AshiqWeeks(ctx)
		if err != nil {
			t.Fatal(err)
		}
		return w
	}
	want := domain.AshiqWeek{Week: "2026-12-28", AshiqID: doc.ID, Pinned: true}
	if w := weeks(); len(w.Weeks) != 1 || w.Weeks[0] != want {
		t.Fatalf("pinned: %+v", w)
	}
	if err := svc.PinAshiqWeek(ctx, boss, "2026-12-28", ""); err != nil || len(weeks().Weeks) != 0 {
		t.Errorf("unpinned: %v %+v", err, weeks())
	}
	if err := svc.ExcludeFromWeeks(ctx, boss, []string{doc.ID, doc.ID}); err != nil || len(weeks().Excluded) != 1 {
		t.Errorf("excluded: %v %+v", err, weeks())
	}
	if err := svc.ExcludeFromWeeks(ctx, boss, []string{"yox"}); !errors.As(err, new(cms.ValidationError)) {
		t.Errorf("excluded one that is not there: %v", err)
	}
	if err := svc.ExcludeFromWeeks(ctx, boss, []string{}); err != nil || len(weeks().Excluded) != 0 {
		t.Errorf("nobody excluded: %v %+v", err, weeks())
	}
	list, err := svc.AuditLog(ctx, boss, cms.AuditFilter{Group: "site"}, first)
	if err != nil || list.Total != 4 {
		t.Errorf("the journal has %d entries, want 4: %v", list.Total, err)
	}
}

// The rotation does not write over a pin.
func TestRotationKeepsThePin(t *testing.T) {
	pool := fresh(t, storetest.Fixture())
	ctx := context.Background()
	st, repo := postgres.New(pool), postgres.NewCMS(pool)
	if err := st.SetAshiqWeek(ctx, "2026-12-21", "a"); err != nil {
		t.Fatal(err)
	}
	if err := repo.PinAshiqWeek(ctx, "2026-12-21", "b"); err != nil {
		t.Fatal(err)
	}
	if err := st.SetAshiqWeek(ctx, "2026-12-21", "c"); err != nil {
		t.Fatal(err)
	}
	if w, err := st.AshiqWeeks(ctx); err != nil || w.Weeks[0].AshiqID != "b" || !w.Weeks[0].Pinned {
		t.Errorf("%v %+v", err, w)
	}
}
