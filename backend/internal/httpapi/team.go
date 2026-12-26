package httpapi

import (
	"io"
	"net/http"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
)

// The team (A12), the editor's own profile (A18) and the links.

func (a *api) cmsInvites(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	list, err := a.cms.Invites(r.Context(), p)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": list, "verifyMail": a.cms.MailVerified()})
}

func (a *api) cmsNewLink(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		Kind   cms.LinkKind `json:"kind"`
		Email  string       `json:"email"`
		Name   string       `json:"name"`
		Role   cms.Role     `json:"role"`
		UserID string       `json:"userId"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	token, err := a.cms.NewLink(r.Context(), p, in.Kind, in.Email, in.Name, in.Role, in.UserID)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	// The token goes after «#»: browsers do not send that part, so it is in
	// no log of a server or a proxy.
	writeJSON(w, http.StatusCreated, map[string]any{"url": a.opts.BaseURL + "/cms/devet#" + token})
}

func (a *api) cmsDropInvite(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	a.cmsDone(w, r, a.cms.DropInvite(r.Context(), p, r.PathValue("id")))
}

func (a *api) cmsOpenLink(w http.ResponseWriter, r *http.Request, _ cms.Principal) {
	var in struct {
		Token string `json:"token"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	v, err := a.cms.OpenLink(r.Context(), in.Token)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func (a *api) cmsUseLink(w http.ResponseWriter, r *http.Request, _ cms.Principal) {
	var in struct {
		Token    string `json:"token"`
		Name     string `json:"name"`
		Password string `json:"password"`
		Code     string `json:"code"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	if len(in.Password) > 1024 || len(in.Code) > 16 {
		a.cmsFail(w, r, cms.ErrInvalidCredentials)
		return
	}
	codes, err := a.cms.UseLink(r.Context(), in.Token, in.Name, in.Password, in.Code)
	a.recoveryCodes(w, r, codes, err)
}

func (a *api) cmsMe(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	me, err := a.cms.Me(r.Context(), p)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, me)
}

func (a *api) cmsSetMe(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		Name string `json:"name"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	a.cmsDone(w, r, a.cms.SetMyName(r.Context(), p, in.Name))
}

func (a *api) cmsMyPassword(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		Old string `json:"old"`
		New string `json:"new"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	if len(in.Old) > 1024 || len(in.New) > 1024 {
		a.cmsFail(w, r, cms.ValidationError{Msg: "the old password is wrong"})
		return
	}
	a.cmsDone(w, r, a.cms.ChangePassword(r.Context(), p, in.Old, in.New))
}

func (a *api) cmsEndSession(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	a.cmsDone(w, r, a.cms.EndSession(r.Context(), p, r.PathValue("id")))
}

func (a *api) cmsSetAvatar(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 300<<10))
	if err != nil {
		a.bodyFail(w, r, errTooLarge)
		return
	}
	a.cmsDone(w, r, a.cms.SetAvatar(r.Context(), p, raw))
}

func (a *api) cmsDropAvatar(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	a.cmsDone(w, r, a.cms.SetAvatar(r.Context(), p, nil))
}

func (a *api) cmsAvatar(w http.ResponseWriter, r *http.Request, _ cms.Principal) {
	b, err := a.cms.Avatar(r.Context(), r.PathValue("id"))
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "image/jpeg")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = w.Write(b)
}
