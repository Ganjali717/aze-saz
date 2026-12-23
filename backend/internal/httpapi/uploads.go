package httpapi

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
	"github.com/Ganjali717/aze-saz/backend/internal/uploads"
)

// Large media files (C5): the browser asks for part URLs here and sends the
// parts to the quarantine bucket itself. An upload belongs to the editor who
// started it: for everybody else it does not exist.

// uploadView is an unfinished upload. The object key and the store's own
// upload id stay on the server.
type uploadView struct {
	ID        string    `json:"id"`
	MediaID   string    `json:"mediaId,omitempty"`
	Name      string    `json:"name"`
	Size      int64     `json:"size"`
	Modified  int64     `json:"modified"`
	PartSize  int64     `json:"partSize"`
	Parts     int       `json:"parts"`
	Done      []int     `json:"done"`
	CreatedAt time.Time `json:"createdAt"`
}

func viewUpload(u uploads.Upload, done []int) uploadView {
	return uploadView{ID: u.ID, MediaID: u.MediaID, Name: u.Name, Size: u.Size, Modified: u.Modified, PartSize: uploads.PartSize,
		Parts: uploads.Parts(u.Size), Done: done, CreatedAt: u.CreatedAt}
}

// uploadsFor checks the role and that uploads in parts are on; nil = it has
// answered.
func (a *api) uploadsFor(w http.ResponseWriter, r *http.Request, p cms.Principal) *uploads.Service {
	if !cms.CanEditKind(p.Role, domain.KindMedia) {
		a.cmsFail(w, r, cms.ErrForbidden)
		return nil
	}
	if a.opts.Media == nil || a.opts.Media.Uploads == nil {
		writeError(w, http.StatusServiceUnavailable, "uploads_unavailable", "uploads in parts are not configured")
		return nil
	}
	return a.opts.Media.Uploads
}

func (a *api) uploadFail(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, uploads.ErrNotFound):
		err = cms.ErrNotFound
	case errors.Is(err, uploads.ErrTooLarge):
		writeError(w, http.StatusRequestEntityTooLarge, "too_large", "the file is larger than 2 GB")
		return
	case errors.Is(err, uploads.ErrTooMany):
		err = cms.ValidationError{Msg: "at most 20 unfinished uploads"}
	case errors.Is(err, uploads.ErrIncomplete):
		writeError(w, http.StatusConflict, "incomplete", "parts of the file are missing")
		return
	case errors.Is(err, media.ErrUnsupported):
		err = cms.ErrFileType
	}
	a.cmsFail(w, r, err)
}

// cmsUploads lists the editor's unfinished uploads: after a reload the same
// file goes on from where it stopped.
func (a *api) cmsUploads(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	s := a.uploadsFor(w, r, p)
	if s == nil {
		return
	}
	list, err := s.Repo.List(r.Context(), p.UserID)
	if err != nil {
		a.uploadFail(w, r, err)
		return
	}
	out := []uploadView{}
	for _, u := range list {
		if time.Since(u.CreatedAt) > uploads.KeepFor {
			continue
		}
		done, err := s.Done(r.Context(), u)
		if err != nil {
			a.uploadFail(w, r, err)
			return
		}
		out = append(out, viewUpload(u, done))
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": out})
}

func (a *api) cmsStartUpload(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	s := a.uploadsFor(w, r, p)
	if s == nil {
		return
	}
	var in struct {
		Name     string `json:"name"`
		Size     int64  `json:"size"`
		Modified int64  `json:"modified"`
		MediaID  string `json:"mediaId"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	if strings.TrimSpace(in.Name) == "" || in.Size <= 0 {
		a.uploadFail(w, r, cms.ValidationError{Msg: "file is required"})
		return
	}
	u, err := s.Start(r.Context(), uploads.Upload{UserID: p.UserID, MediaID: in.MediaID, Name: uploadName(in.Name), Size: in.Size, Modified: in.Modified})
	if err != nil {
		a.uploadFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, viewUpload(u, []int{}))
}

// maxSigned is how many part URLs one request gives.
const maxSigned = 10

// cmsUploadParts gives presigned URLs. They are credentials for one part of
// one upload: in the body only, never logged.
func (a *api) cmsUploadParts(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	s := a.uploadsFor(w, r, p)
	if s == nil {
		return
	}
	var in struct {
		Parts []int `json:"parts"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	if len(in.Parts) > maxSigned {
		a.uploadFail(w, r, cms.ValidationError{Msg: "at most 10 parts at once"})
		return
	}
	u, err := s.Repo.Get(r.Context(), r.PathValue("id"), p.UserID)
	if err != nil {
		a.uploadFail(w, r, err)
		return
	}
	urls := map[int]string{}
	for _, n := range in.Parts {
		if urls[n], err = s.Sign(r.Context(), u, n); err != nil {
			a.uploadFail(w, r, err)
			return
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"urls": urls})
}

// cmsCompleteUpload joins the parts and queues the file: for its media item,
// or for a draft made from it (mockup A02). The worker scans it before
// anything of it is stored elsewhere.
func (a *api) cmsCompleteUpload(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	s := a.uploadsFor(w, r, p)
	if s == nil {
		return
	}
	ctx, m := r.Context(), a.opts.Media
	u, err := s.Repo.Get(ctx, r.PathValue("id"), p.UserID)
	if err != nil {
		a.uploadFail(w, r, err)
		return
	}
	typ, err := s.Join(ctx, u)
	if err != nil {
		if errors.Is(err, media.ErrUnsupported) {
			_ = s.Drop(ctx, u) // not a media file: nothing of it stays
		}
		a.uploadFail(w, r, err)
		return
	}
	if u.MediaID == "" {
		doc, err := a.cms.DraftFromFile(ctx, p, u.Name, typ)
		if err != nil {
			a.uploadFail(w, r, err)
			return
		}
		u.MediaID = doc.ID
		// Repeated after a lost answer, it finds this draft.
		if err := s.Repo.SetMedia(ctx, u.ID, doc.ID); err != nil {
			a.uploadFail(w, r, err)
			return
		}
	}
	if err := m.Enqueue(ctx, u.MediaID, media.RemoteRef(u.Key), u.Name); err != nil {
		a.uploadFail(w, r, err)
		return
	}
	a.cms.Record(ctx, p, "media_uploaded", "media", u.MediaID, map[string]any{"file": u.Name, "parts": uploads.Parts(u.Size)})
	if err := s.Repo.Delete(ctx, u.ID); err != nil {
		a.uploadFail(w, r, err)
		return
	}
	doc, err := a.cms.Get(ctx, p, domain.KindMedia, u.MediaID)
	if err != nil {
		a.uploadFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, doc)
}

func (a *api) cmsDropUpload(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	s := a.uploadsFor(w, r, p)
	if s == nil {
		return
	}
	u, err := s.Repo.Get(r.Context(), r.PathValue("id"), p.UserID)
	if err == nil {
		err = s.Drop(r.Context(), u)
	}
	if err != nil {
		a.uploadFail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
