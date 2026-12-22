package postgres

import (
	"context"
	"encoding/json"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres/db"
)

var _ cms.SettingsStore = (*CMS)(nil)

func (c *CMS) Setting(ctx context.Context, key string) (cms.Setting, error) {
	r, err := c.q.GetSetting(ctx, key)
	if err != nil {
		return cms.Setting{}, notFound(err)
	}
	return cms.Setting{Value: r.Value, UpdatedAt: r.UpdatedAt, ActorEmail: r.ActorEmail}, nil
}

func (c *CMS) PutSetting(ctx context.Context, key string, value json.RawMessage, actor string, at time.Time) error {
	return conflict(c.q.PutSetting(ctx, db.PutSettingParams{Key: key, Value: value, UpdatedAt: at, ActorEmail: actor}))
}

func (c *CMS) WorkflowCounts(ctx context.Context) (map[domain.Kind]map[domain.Workflow]int, error) {
	rows, err := c.q.WorkflowCounts(ctx)
	if err != nil {
		return nil, err
	}
	out := map[domain.Kind]map[domain.Workflow]int{}
	for _, r := range rows {
		k := domain.Kind(r.Kind)
		if out[k] == nil {
			out[k] = map[domain.Workflow]int{}
		}
		out[k][domain.Workflow(r.Workflow)] = int(r.N)
	}
	return out, nil
}
