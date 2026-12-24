package httpapi

import (
	"net/http"
	"strconv"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// The builder of the lineage («Şəcərə»).

func (a *api) cmsLineage(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	d, err := a.cms.Lineage(r.Context(), p)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, d)
}

func (a *api) cmsSaveLink(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		ID       string              `json:"id"`
		Type     domain.RelationType `json:"type"`
		From     string              `json:"from"`
		To       string              `json:"to"`
		SourceID *string             `json:"sourceId"`
		Page     *string             `json:"page"`
		Status   domain.SourceStatus `json:"status"`
		Note     *string             `json:"note"`
		Years    *string             `json:"years"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	id, err := a.cms.SaveLink(r.Context(), p, cms.LineageLink{ID: in.ID, Type: in.Type, From: in.From, To: in.To, SourceID: in.SourceID,
		Page: in.Page, Status: in.Status, Note: in.Note, Years: in.Years})
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"id": id})
}

func (a *api) cmsDropLink(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	a.cmsDone(w, r, a.cms.DropLink(r.Context(), p, r.PathValue("id")))
}

func (a *api) cmsSetPins(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		Pins map[string]float64 `json:"pins"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	a.cmsDone(w, r, a.cms.SetPins(r.Context(), p, in.Pins))
}

func (a *api) cmsScanLineage(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	n, err := a.cms.ScanLineage(r.Context(), p)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"found": n})
}

func (a *api) cmsPublishLineage(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	n, err := a.cms.PublishLineage(r.Context(), p)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"version": n})
}

func (a *api) cmsRestoreLineage(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	n, _ := strconv.Atoi(r.PathValue("n"))
	a.cmsDone(w, r, a.cms.RestoreLineage(r.Context(), p, n))
}
