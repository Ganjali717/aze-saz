package httpapi

import (
	"net/http"
	"strconv"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// The media library (mockup A19).

func (a *api) cmsLibrary(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	q := r.URL.Query()
	offset, _ := strconv.Atoi(q.Get("offset"))
	page, err := a.cms.ListLibrary(r.Context(), p, cms.LibraryQuery{Kind: domain.MediaKind(q.Get("kind")), Folder: q.Get("folder"), Text: q.Get("q"), Offset: offset})
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, page)
}

type folderBody struct {
	Name string `json:"name"`
}

func (a *api) cmsAddFolder(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in folderBody
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	f, err := a.cms.AddFolder(r.Context(), p, in.Name)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, f)
}

func (a *api) cmsRenameFolder(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in folderBody
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	a.cmsDone(w, r, a.cms.RenameFolder(r.Context(), p, r.PathValue("id"), in.Name))
}

func (a *api) cmsDeleteFolder(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	a.cmsDone(w, r, a.cms.DeleteFolder(r.Context(), p, r.PathValue("id")))
}

func (a *api) cmsMoveToFolder(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		IDs      []string `json:"ids"`
		FolderID *string  `json:"folderId"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	a.cmsDone(w, r, a.cms.MoveToFolder(r.Context(), p, in.IDs, in.FolderID))
}

func (a *api) cmsMediaUsage(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	list, err := a.cms.MediaUsage(r.Context(), p, r.PathValue("id"))
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": list})
}
