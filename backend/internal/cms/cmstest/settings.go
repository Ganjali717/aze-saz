package cmstest

import (
	"context"
	"encoding/json"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

var _ cms.SettingsStore = (*Repo)(nil)

func (r *Repo) Setting(_ context.Context, key string) (cms.Setting, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	s, ok := r.settings[key]
	if !ok {
		return cms.Setting{}, cms.ErrNotFound
	}
	return s, nil
}

func (r *Repo) PutSetting(_ context.Context, key string, value json.RawMessage, actor string, at time.Time) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.settings[key] = cms.Setting{Value: append(json.RawMessage(nil), value...), UpdatedAt: at, ActorEmail: actor}
	return nil
}

func (r *Repo) WorkflowCounts(_ context.Context) (map[domain.Kind]map[domain.Workflow]int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := map[domain.Kind]map[domain.Workflow]int{}
	for _, d := range r.items {
		if out[d.Kind] == nil {
			out[d.Kind] = map[domain.Workflow]int{}
		}
		out[d.Kind][d.Workflow]++
	}
	return out, nil
}
