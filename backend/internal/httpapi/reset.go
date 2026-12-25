package httpapi

import (
	"net/http"
	"strings"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
)

// canReset: a reset needs letters and the anti-spam check.
func (a *api) canReset() bool {
	return a.cms != nil && a.cms.CanMail() && a.opts.Turnstile != nil
}

// cmsRequestReset asks for a link by mail. The answer is the same for every
// address, and comes before anything is looked up.
func (a *api) cmsRequestReset(w http.ResponseWriter, r *http.Request, _ cms.Principal) {
	var in struct {
		Email          string `json:"email"`
		TurnstileToken string `json:"turnstileToken"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	if !a.canReset() {
		writeError(w, http.StatusServiceUnavailable, "reset_unavailable", "letters are not set up, ask the head administrator")
		return
	}
	ok, err := a.opts.Turnstile.Verify(r.Context(), in.TurnstileToken, a.clientIP(r))
	if err != nil {
		a.opts.Logger.WarnContext(r.Context(), "turnstile check failed", "err", err)
	}
	if !ok {
		writeError(w, http.StatusBadRequest, "captcha", "anti-spam check failed, reload the page and try again")
		return
	}
	if email := strings.TrimSpace(in.Email); len(email) <= 254 {
		if err := a.cms.RequestReset(r.Context(), email, a.clientIP(r)); err != nil {
			a.cmsFail(w, r, err)
			return
		}
	}
	writeJSON(w, http.StatusAccepted, map[string]string{"status": "accepted"})
}

func (a *api) cmsOpenReset(w http.ResponseWriter, r *http.Request, _ cms.Principal) {
	var in struct {
		Token string `json:"token"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	v, err := a.cms.OpenReset(r.Context(), in.Token)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func (a *api) cmsUseReset(w http.ResponseWriter, r *http.Request, _ cms.Principal) {
	var in struct {
		Token    string `json:"token"`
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
	s, err := a.cms.UseReset(r.Context(), in.Token, in.Password, in.Code, a.clientIP(r))
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	next := "login"
	if s.Token != "" {
		http.SetCookie(w, a.enrolCookie(s.Token, s.Expires))
		next = "enrol"
	}
	writeJSON(w, http.StatusOK, map[string]string{"next": next})
}
