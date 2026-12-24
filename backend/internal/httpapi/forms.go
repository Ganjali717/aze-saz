package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime/multipart"
	"net/http"
	"net/url"
	"path/filepath"
	"strings"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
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
			handle(a, w, r) // sets its own limit of the body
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

// Files of «Material təqdim et»: a few, small enough for one request.
const (
	maxFormFiles    = 5
	maxFormFileSize = 90 << 20 // all together, with the text
	formUploadTime  = 20 * time.Minute
)

// receiveForm reads the entry and, of a multipart request, leaves the reader
// at its files. The text comes first: files are read only after the
// anti-spam check.
func (a *api) receiveForm(w http.ResponseWriter, r *http.Request) (in formBody, files *multipart.Reader, err error) {
	if !strings.HasPrefix(r.Header.Get("Content-Type"), "multipart/form-data") {
		r.Body = http.MaxBytesReader(w, r.Body, maxFormBody)
		return in, nil, decodeStrict(r, &in)
	}
	rc := http.NewResponseController(w)
	until := time.Now().Add(formUploadTime)
	if err := errors.Join(rc.SetReadDeadline(until), rc.SetWriteDeadline(until.Add(time.Minute))); err != nil && !errors.Is(err, http.ErrNotSupported) {
		return in, nil, err
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxFormFileSize)
	mr, err := r.MultipartReader()
	if err != nil {
		return in, nil, cms.ValidationError{Msg: "invalid JSON body"}
	}
	part, err := mr.NextPart()
	if err != nil || part.FormName() != "data" {
		return in, nil, cms.ValidationError{Msg: "invalid JSON body"}
	}
	dec := json.NewDecoder(io.LimitReader(part, maxFormBody))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil {
		return in, nil, cms.ValidationError{Msg: "invalid JSON body"}
	}
	return in, mr, nil
}

type sentFile struct {
	name, orig string
	typ        media.Type
}

// receiveFiles puts the files of an entry into the quarantine. All of them
// or none: the sender is told what is wrong and nothing is left behind.
func (a *api) receiveFiles(mr *multipart.Reader) (files []sentFile, err error) {
	m := a.opts.Media
	defer func() {
		if err != nil {
			for _, f := range files {
				m.discard(f.name)
			}
			files = nil
		}
	}()
	for {
		part, err := mr.NextPart()
		if errors.Is(err, io.EOF) {
			return files, nil
		}
		if err != nil {
			return files, sizeError(err)
		}
		if part.FormName() != "file" || part.FileName() == "" {
			continue
		}
		if m == nil {
			return files, errNoMedia
		}
		if len(files) == maxFormFiles {
			return files, cms.ValidationError{Msg: "files: up to 5"}
		}
		name, err := m.quarantine(part)
		if err != nil {
			return files, sizeError(err)
		}
		files = append(files, sentFile{name: name, orig: uploadName(part.FileName())})
		typ, _, err := media.Detect(filepath.Join(m.Quarantine, name))
		if errors.Is(err, media.ErrUnsupported) {
			err = cms.ErrFileType
		}
		if err != nil {
			return files, err
		}
		files[len(files)-1].typ = typ
	}
}

var errNoMedia = errors.New("the media pipeline is not configured")

func sizeError(err error) error {
	var mbe *http.MaxBytesError
	if errors.As(err, &mbe) {
		return errTooLarge
	}
	return err
}
func (a *api) submitContact(w http.ResponseWriter, r *http.Request) { a.submit(w, r, cms.FormContact) }

func (a *api) submit(w http.ResponseWriter, r *http.Request, form string) {
	if a.cms == nil || a.opts.Turnstile == nil {
		writeError(w, http.StatusServiceUnavailable, "forms_unavailable", "forms need the database and Turnstile keys")
		return
	}
	if !a.originAllowed(r) {
		writeBadOrigin(w, a.opts.BaseURL)
		return
	}
	in, mr, err := a.receiveForm(w, r)
	if err != nil {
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
	entry := cms.Submission{
		Form: form, Name: strings.TrimSpace(in.Name), Email: strings.TrimSpace(in.Email), Subject: strings.TrimSpace(in.Subject),
		MaterialType: strings.TrimSpace(in.MaterialType), Message: strings.TrimSpace(in.Message), Consent: in.Consent,
	}
	// Checked before the files are read: nothing is stored for a bad entry.
	if err := cms.ValidateSubmission(entry); err != nil {
		a.cmsFail(w, r, err)
		return
	}
	var files []sentFile
	if mr != nil && form == cms.FormMaterial {
		if files, err = a.receiveFiles(mr); err != nil {
			if errors.Is(err, errNoMedia) {
				writeError(w, http.StatusServiceUnavailable, "media_unavailable", "files cannot be taken now")
				return
			}
			a.bodyFail(w, r, err)
			return
		}
	}
	id, err := a.cms.Submit(r.Context(), entry)
	for i, f := range files {
		var mediaID string
		if err == nil {
			mediaID, err = a.cms.AttachFile(r.Context(), id, f.orig, f.typ)
		}
		if err == nil {
			err = a.opts.Media.Enqueue(r.Context(), mediaID, f.name, f.orig)
		}
		if err != nil {
			for _, x := range files[i:] {
				a.opts.Media.discard(x.name)
			}
			break
		}
	}
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]string{"status": "received"})
}
