package postgres_test

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
)

func TestSettingsStoreOnPostgres(t *testing.T) {
	_, repo := cmsService(t)
	ctx := context.Background()
	if _, err := repo.Setting(ctx, "site"); err != cms.ErrNotFound {
		t.Fatalf("missing setting: %v", err)
	}
	at := time.Now().UTC().Truncate(time.Millisecond)
	if err := repo.PutSetting(ctx, "site", json.RawMessage(`{"contacts":{"email":"a@b.az"}}`), "x@test.az", at); err != nil {
		t.Fatal(err)
	}
	if err := repo.PutSetting(ctx, "site", json.RawMessage(`{"contacts":{"email":"c@d.az"}}`), "y@test.az", at); err != nil {
		t.Fatal(err)
	}
	s, err := repo.Setting(ctx, "site")
	if err != nil || s.ActorEmail != "y@test.az" || string(s.Value) != `{"contacts": {"email": "c@d.az"}}` {
		t.Fatalf("setting: %+v %s %v", s, s.Value, err)
	}
	if err := repo.PutSetting(ctx, "secrets", json.RawMessage(`{}`), "x@test.az", at); err == nil {
		t.Fatal("unknown key accepted")
	}
	if err := repo.PutSetting(ctx, "site", json.RawMessage(`[1]`), "x@test.az", at); err == nil {
		t.Fatal("non-object accepted")
	}
	counts, err := repo.WorkflowCounts(ctx)
	if err != nil || len(counts) == 0 {
		t.Fatalf("counts: %v %v", counts, err)
	}
}
