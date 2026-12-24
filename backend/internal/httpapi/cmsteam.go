package httpapi

import (
	"net/http"
	"strings"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// Comments, presence and planned publishing of an item.

func itemRef(r *http.Request) domain.Ref {
	return domain.Ref{Kind: domain.Kind(r.PathValue("kind")), ID: r.PathValue("id")}
}

func (a *api) cmsTeam(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	t, err := a.cms.Team(r.Context(), p, itemRef(r))
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, t)
}

func (a *api) cmsAddComment(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		ParentID *string `json:"parentId"`
		Field    string  `json:"field"`
		Quote    string  `json:"quote"`
		Body     string  `json:"body"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	c, err := a.cms.AddComment(r.Context(), p, itemRef(r), cms.Comment{ParentID: in.ParentID, Field: in.Field, Quote: in.Quote, Body: in.Body})
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, c)
}

func (a *api) cmsResolveComment(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		Resolved bool `json:"resolved"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	a.cmsDone(w, r, a.cms.ResolveComment(r.Context(), p, r.PathValue("id"), in.Resolved))
}

func (a *api) cmsDeleteComment(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	a.cmsDone(w, r, a.cms.DeleteComment(r.Context(), p, r.PathValue("id")))
}

func (a *api) cmsMentions(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	list, err := a.cms.Mentions(r.Context(), p)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": list})
}

func (a *api) cmsPlan(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		At *time.Time `json:"at"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	a.cmsDone(w, r, a.cms.SetPlan(r.Context(), p, itemRef(r), in.At))
}

// cmsDone answers a change that returns nothing.
func (a *api) cmsDone(w http.ResponseWriter, r *http.Request, err error) {
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// cmsTitles answers ?ref=ashiq:ashiq-x&ref=… with the names of the items.
func (a *api) cmsTitles(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	type named struct {
		domain.Ref
		Title string `json:"title"`
	}
	var refs []domain.Ref
	for _, x := range r.URL.Query()["ref"] {
		if kind, id, ok := strings.Cut(x, ":"); ok {
			refs = append(refs, domain.Ref{Kind: domain.Kind(kind), ID: id})
		}
	}
	titles, err := a.cms.Titles(r.Context(), p, refs)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	out := []named{}
	for _, ref := range refs {
		if t, ok := titles[ref]; ok {
			out = append(out, named{ref, t})
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": out})
}
