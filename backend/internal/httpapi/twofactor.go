package httpapi

import (
	"net/http"
	"strings"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
)

// The cookie of a started two-factor set-up: it opens the two routes below
// and nothing else (cms.EnrolTTL).
const (
	enrolCookieSecure = "__Host-goyce_enrol"
	enrolCookieDev    = "goyce_enrol"
)

func (a *api) enrolCookie(token string, expires time.Time) *http.Cookie {
	c := &http.Cookie{Name: enrolCookieDev, Value: token, Path: "/", Expires: expires, HttpOnly: true, Secure: a.secureCookies(), SameSite: http.SameSiteStrictMode}
	if a.secureCookies() {
		c.Name = enrolCookieSecure
	}
	if token == "" {
		c.MaxAge = -1
	}
	return c
}

func (a *api) enrolToken(r *http.Request) string {
	if c, err := r.Cookie(a.enrolCookie("", time.Time{}).Name); err == nil {
		return c.Value
	}
	return ""
}

// cmsStartLogin takes the e-mail and the password. «code» is the answer to
// everybody but the owner of an account without an authenticator.
func (a *api) cmsStartLogin(w http.ResponseWriter, r *http.Request, _ cms.Principal) {
	var in struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	next := map[string]string{"next": "code"}
	if len(in.Email) > 254 || len(in.Password) > 1024 {
		writeJSON(w, http.StatusOK, next)
		return
	}
	s, err := a.cms.StartLogin(r.Context(), strings.TrimSpace(in.Email), in.Password, a.clientIP(r))
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	if s.Token != "" {
		http.SetCookie(w, a.enrolCookie(s.Token, s.Expires))
		next["next"] = "enrol"
	}
	writeJSON(w, http.StatusOK, next)
}

func (a *api) cmsOpenEnrolment(w http.ResponseWriter, r *http.Request, _ cms.Principal) {
	v, err := a.cms.OpenEnrolment(r.Context(), a.enrolToken(r))
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func (a *api) cmsConfirmEnrolment(w http.ResponseWriter, r *http.Request, _ cms.Principal) {
	var in struct {
		Code string `json:"code"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	if len(in.Code) > 16 {
		in.Code = ""
	}
	res, codes, err := a.cms.ConfirmEnrolment(r.Context(), a.enrolToken(r), in.Code, a.clientIP(r))
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	http.SetCookie(w, a.enrolCookie("", time.Time{}))
	a.startSession(w, r, res)
	writeJSON(w, http.StatusOK, struct {
		sessionBody
		RecoveryCodes []string `json:"recoveryCodes"`
	}{sessionBody{User: res.Principal, ExpiresAt: &res.Expires}, codes})
}

// recoveryCodes shows new codes, the only time they are seen.
func (a *api) recoveryCodes(w http.ResponseWriter, r *http.Request, codes []string, err error) {
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	if codes == nil {
		codes = []string{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"recoveryCodes": codes})
}

func (a *api) cmsRenewRecovery(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		Code string `json:"code"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	codes, err := a.cms.RenewRecoveryCodes(r.Context(), p, in.Code)
	a.recoveryCodes(w, r, codes, err)
}

func (a *api) cmsResetTOTP(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	a.cmsDone(w, r, a.cms.ResetTOTP(r.Context(), &p, r.PathValue("id")))
}
