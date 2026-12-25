package httpapi

import (
	"net/http"
)

type healthResponse struct {
	Status string `json:"status"`
	BuildInfo
}

// health is liveness: fast and without dependencies (Infra rolls back on it).
func (a *api) health(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, healthResponse{Status: "ok", BuildInfo: a.opts.Build})
}

type readyResponse struct {
	Status string            `json:"status"`
	Checks map[string]string `json:"checks"`
}

// ready is readiness: every dependency check must pass. Failure details go to
// the log; the response only names the failing check.
func (a *api) ready(w http.ResponseWriter, r *http.Request) {
	resp := readyResponse{Status: "ok", Checks: map[string]string{}}
	status := http.StatusOK
	if a.opts.Ready != nil {
		for name, err := range a.opts.Ready(r.Context()) {
			if err != nil {
				a.opts.Logger.WarnContext(r.Context(), "readiness check failed", "check", name, "err", err)
				resp.Checks[name], resp.Status, status = "fail", "unavailable", http.StatusServiceUnavailable
				continue
			}
			resp.Checks[name] = "ok"
		}
	}
	writeJSON(w, status, resp)
}

func (a *api) meta(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	m, err := a.catalog.Meta(r.Context())
	writeItem(w, r, m, err)
}

// clientConfig is what the site needs to know of the environment it runs in:
// one image serves staging and production. Public values only.
type clientConfig struct {
	TurnstileSiteKey string `json:"turnstileSiteKey"`
	// PasswordReset: letters can be sent, so a password can be reset by mail.
	PasswordReset bool `json:"passwordReset"`
}

func (a *api) config(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	writeItem(w, r, clientConfig{TurnstileSiteKey: a.opts.TurnstileSiteKey, PasswordReset: a.canReset()}, nil)
}

func (a *api) home(w http.ResponseWriter, r *http.Request) {
	if !noParams(w, r) {
		return
	}
	h, err := a.catalog.Home(r.Context())
	writeItem(w, r, h, err)
}
