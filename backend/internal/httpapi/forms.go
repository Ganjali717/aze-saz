package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
)

// Turnstile verifies a Cloudflare Turnstile token on the server.
type Turnstile interface {
	Verify(ctx context.Context, token, ip string) (bool, error)
}

// TurnstileHTTP calls Cloudflare siteverify. In development the documented
// Cloudflare test keys are used (SECURITY.md §5a).
type TurnstileHTTP struct {
	Secret string
	Client *http.Client
	URL    string // default: the Cloudflare endpoint
}

const turnstileURL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"

// Verify asks Cloudflare whether token is valid. The secret is never logged.
func (t TurnstileHTTP) Verify(ctx context.Context, token, ip string) (bool, error) {
	if t.Secret == "" || token == "" || len(token) > 2048 {
		return false, nil
	}
	endpoint := t.URL
	if endpoint == "" {
		endpoint = turnstileURL
	}
	form := url.Values{"secret": {t.Secret}, "response": {token}}
	if ip != "" {
		form.Set("remoteip", ip)
	}
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return false, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	c := t.Client
	if c == nil {
		c = http.DefaultClient
	}
	resp, err := c.Do(req)
	if err != nil {
		return false, errors.New("turnstile: siteverify unreachable")
	}
	defer func() { _ = resp.Body.Close() }()
	var out struct {
		Success bool `json:"success"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(nil, resp.Body, 64<<10)).Decode(&out); err != nil {
		return false, errors.New("turnstile: bad siteverify response")
	}
	return out.Success, nil
}

// DefaultFormLimit: 5 submissions per 10 minutes per address.
var DefaultFormLimit = RateLimit{PerMinute: 1, Burst: 5}

// FormRoutes are the two public mutating endpoints (SECURITY.md §5a).
var FormRoutes = []Route{
	{Method: "POST", Pattern: "/submissions", cache: cacheNone, handler: (*api).submitMaterial},
	{Method: "POST", Pattern: "/contact", cache: cacheNone, handler: (*api).submitContact},
}

// maxFormBody caps a form request (32 KB).
const maxFormBody = 32 << 10

func (a *api) registerForms() {
	lim := newLimiter(a.opts.Logger, a.opts.FormLimit, a.opts.TrustedProxy)
	for _, rt := range FormRoutes {
		handle := rt.handler
		h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			r.Body = http.MaxBytesReader(w, r.Body, maxFormBody)
			handle(a, w, r)
		})
		a.mux.Handle(rt.Method+" "+apiPrefix+rt.Pattern, noStore(lim.middleware(h)))
	}
}

type formBody struct {
	Name           string `json:"name"`
	Email          string `json:"email"`
	Subject        string `json:"subject"`
	MaterialType   string `json:"materialType"`
	Message        string `json:"message"`
	Consent        bool   `json:"consent"`
	Website        string `json:"website"` // honeypot: people never fill it
	TurnstileToken string `json:"turnstileToken"`
}

func (a *api) submitMaterial(w http.ResponseWriter, r *http.Request) {
	a.submit(w, r, cms.FormMaterial)
}
func (a *api) submitContact(w http.ResponseWriter, r *http.Request) { a.submit(w, r, cms.FormContact) }

func (a *api) submit(w http.ResponseWriter, r *http.Request, form string) {
	if a.cms == nil || a.opts.Turnstile == nil {
		writeError(w, http.StatusServiceUnavailable, "forms_unavailable", "forms need the database and Turnstile keys")
		return
	}
	if !a.originAllowed(r) {
		writeError(w, http.StatusForbidden, "bad_origin", "request origin is not allowed")
		return
	}
	var in formBody
	if err := decodeStrict(r, &in); err != nil {
		if errors.Is(err, errTooLarge) {
			writeError(w, http.StatusRequestEntityTooLarge, "too_large", "request body is too large")
			return
		}
		writeError(w, http.StatusBadRequest, "bad_request", "invalid JSON body")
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
	// Honeypot: answer exactly like a success, store nothing.
	if in.Website != "" {
		a.opts.Logger.InfoContext(r.Context(), "form honeypot hit", "form", form)
		writeJSON(w, http.StatusAccepted, map[string]string{"status": "received"})
		return
	}
	err = a.cms.Submit(r.Context(), cms.Submission{
		Form: form, Name: strings.TrimSpace(in.Name), Email: strings.TrimSpace(in.Email), Subject: strings.TrimSpace(in.Subject),
		MaterialType: strings.TrimSpace(in.MaterialType), Message: strings.TrimSpace(in.Message), Consent: in.Consent,
	})
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]string{"status": "received"})
}
