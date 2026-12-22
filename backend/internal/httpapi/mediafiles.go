package httpapi

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"io"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/mediaurl"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
)

// MediaOptions wires the media pipeline into the API (M3.5).
type MediaOptions struct {
	Store      storage.Store
	Buckets    storage.Names
	Secret     []byte // MEDIA_HMAC_SECRET
	Quarantine string // QUARANTINE_DIR
	// ServeSigned makes the API verify goyce-media-v1 paths itself under
	// /_media (development; production: the Cloudflare Worker).
	ServeSigned bool
	// Enqueue records an uploaded file for processing.
	Enqueue func(ctx context.Context, mediaID, quarantineName, originalName string) error
	// Job returns the processing state and the stored files of an item.
	Job func(ctx context.Context, mediaID string) (any, error)
	// Original returns the bucket and key of an item's master file.
	Original func(ctx context.Context, mediaID string) (bucket, key string, err error)
	// Rights returns the item's rights (for the restricted presign check).
	Rights func(ctx context.Context, mediaID string) (domain.Rights, error)
}

// Upload limit for the CMS (SECURITY.md §5).
const maxCMSUpload = 2 << 30

// SignedMediaPrefix is where the dev API serves goyce-media-v1 paths.
const SignedMediaPrefix = "/_media"

func (a *api) registerMedia() {
	m := a.opts.Media
	if m == nil {
		return
	}
	if m.ServeSigned {
		a.mux.HandleFunc("GET "+SignedMediaPrefix+"/v1/", a.serveSigned)
		a.mux.HandleFunc("HEAD "+SignedMediaPrefix+"/v1/", a.serveSigned)
	}
}

// serveSigned is the development stand-in for the media Worker
// (docs/infra/media-url-signing.md): same checks, same headers, Range.
func (a *api) serveSigned(w http.ResponseWriter, r *http.Request) {
	m := a.opts.Media
	if r.URL.RawQuery != "" {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}
	key, err := mediaurl.Verify(m.Secret, r.URL.EscapedPath()[len(SignedMediaPrefix):], time.Now())
	if err != nil {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}
	body, info, err := m.Store.Get(r.Context(), m.Buckets.Protected, key, r.Header.Get("Range"))
	if errors.Is(err, storage.ErrNotFound) {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}
	if err != nil {
		a.opts.Logger.ErrorContext(r.Context(), "signed media read failed", "err", err)
		http.Error(w, "unavailable", http.StatusBadGateway)
		return
	}
	defer func() { _ = body.Close() }()
	h := w.Header()
	h.Set("Content-Type", info.ContentType)
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Security-Policy", "default-src 'none'; sandbox")
	h.Set("Cross-Origin-Resource-Policy", "same-site")
	h.Set("Content-Disposition", "inline")
	h.Set("Cache-Control", "private, max-age=300")
	h.Set("Accept-Ranges", "bytes")
	h.Set("Content-Length", strconv.FormatInt(info.Size, 10))
	status := http.StatusOK
	if info.ContentRange != "" {
		h.Set("Content-Range", info.ContentRange)
		status = http.StatusPartialContent
	}
	w.WriteHeader(status)
	if r.Method == http.MethodGet {
		_, _ = io.Copy(w, body)
	}
}

// CMS media routes (registered with the CMS table: session, CSRF, roles).
func (a *api) cmsMediaUpload(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	if !cms.CanEditKind(p.Role, domain.KindMedia) {
		a.cmsFail(w, r, cms.ErrForbidden)
		return
	}
	m := a.opts.Media
	if m == nil {
		writeError(w, http.StatusServiceUnavailable, "media_unavailable", "the media pipeline is not configured")
		return
	}
	id := r.PathValue("id")
	r.Body = http.MaxBytesReader(w, r.Body, maxCMSUpload)
	mr, err := r.MultipartReader()
	if err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", "multipart/form-data with a file is required")
		return
	}
	var part *multipart.Part
	for {
		part, err = mr.NextPart()
		if err != nil {
			writeError(w, http.StatusBadRequest, "bad_request", "no file in the request")
			return
		}
		if part.FormName() == "file" {
			break
		}
	}
	if err := os.MkdirAll(m.Quarantine, 0o750); err != nil {
		a.cmsFail(w, r, err)
		return
	}
	// The server names the file; the original name is metadata only.
	rnd := make([]byte, 16)
	_, _ = rand.Read(rnd)
	name := "up-" + hex.EncodeToString(rnd)
	f, err := os.OpenFile(filepath.Join(m.Quarantine, name), os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0o600) // #nosec G304 -- server-generated name
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	_, cerr := io.Copy(f, part)
	ferr := f.Close()
	if cerr != nil || ferr != nil {
		_ = os.Remove(filepath.Join(m.Quarantine, name))
		var mbe *http.MaxBytesError
		if errors.As(cerr, &mbe) {
			writeError(w, http.StatusRequestEntityTooLarge, "too_large", "the file is larger than 2 GB")
			return
		}
		a.cmsFail(w, r, errors.Join(cerr, ferr))
		return
	}
	orig := uploadName(part.FileName())
	if err := m.Enqueue(r.Context(), id, name, orig); err != nil {
		_ = os.Remove(filepath.Join(m.Quarantine, name))
		a.cmsFail(w, r, err)
		return
	}
	a.cms.Record(r.Context(), p, "media_uploaded", "media", id, map[string]any{"file": orig})
	job, err := m.Job(r.Context(), id)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusAccepted, job)
}

func (a *api) cmsMediaJob(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	if err := cms.Require(p, cms.ActRead); err != nil {
		a.cmsFail(w, r, err)
		return
	}
	if a.opts.Media == nil {
		writeError(w, http.StatusServiceUnavailable, "media_unavailable", "the media pipeline is not configured")
		return
	}
	job, err := a.opts.Media.Job(r.Context(), r.PathValue("id"))
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, job)
}

// cmsMediaPresign gives a 5-minute presigned URL of a restricted master to
// an editor whose role allows it; every issue is audited. The URL is in the
// body only and never logged.
func (a *api) cmsMediaPresign(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	if err := cms.Require(p, cms.ActRestrictedURL); err != nil {
		a.cmsFail(w, r, err)
		return
	}
	m := a.opts.Media
	if m == nil {
		writeError(w, http.StatusServiceUnavailable, "media_unavailable", "the media pipeline is not configured")
		return
	}
	id := r.PathValue("id")
	bucket, key, err := m.Original(r.Context(), id)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	url, err := m.Store.PresignGet(r.Context(), bucket, key, 5*time.Minute)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	a.cms.Record(r.Context(), p, "restricted_url", "media", id, map[string]any{"key": key, "ttl": "5m"})
	writeJSON(w, http.StatusOK, map[string]any{"url": url, "expiresIn": 300})
}

// uploadName is the original file name kept as metadata: no directories, at
// most 200 bytes, and still valid UTF-8 (audit A-010: a byte cut inside an
// Azerbaijani letter made PostgreSQL refuse the upload).
func uploadName(s string) string {
	s = filepath.Base(s)
	if len(s) > 200 {
		s = s[:200]
	}
	return strings.ToValidUTF8(s, "")
}
