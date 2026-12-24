package httpapi

import (
	"cmp"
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
	"github.com/Ganjali717/aze-saz/backend/internal/media"
	"github.com/Ganjali717/aze-saz/backend/internal/mediaurl"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
	"github.com/Ganjali717/aze-saz/backend/internal/uploads"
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
	// Thumb returns the bucket and key of the web picture of an item (its
	// image or poster) at least width wide, or the widest; ErrNotFound: none.
	Thumb func(ctx context.Context, mediaID string, width int) (bucket, key string, err error)
	// Original returns the bucket and key of an item's master file.
	Original func(ctx context.Context, mediaID string) (bucket, key string, err error)
	// Uploads takes large files in parts; nil = off.
	Uploads *uploads.Service
	// Scan returns the virus scan's verdict on the original (media.Scan…).
	Scan func(ctx context.Context, mediaID string) (string, error)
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

// uploadTime is how long one file may take: 2 GB at 3 Mbit/s.
const uploadTime = 100 * time.Minute

// receiveFile stores the first file of a multipart request in the
// quarantine under a name of its own. It answers the request itself when
// that fails (ok = false).
func (a *api) receiveFile(w http.ResponseWriter, r *http.Request, m *MediaOptions) (name, orig string, ok bool) {
	// The server's own limits (30 s to read a request) are for JSON; they
	// cut every upload that took longer.
	rc := http.NewResponseController(w)
	until := time.Now().Add(uploadTime)
	if err := errors.Join(rc.SetReadDeadline(until), rc.SetWriteDeadline(until.Add(time.Minute))); err != nil && !errors.Is(err, http.ErrNotSupported) {
		a.cmsFail(w, r, err)
		return "", "", false
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxCMSUpload)
	mr, err := r.MultipartReader()
	if err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", "multipart/form-data with a file is required")
		return "", "", false
	}
	var part *multipart.Part
	for {
		part, err = mr.NextPart()
		if err != nil {
			writeError(w, http.StatusBadRequest, "bad_request", "no file in the request")
			return "", "", false
		}
		if part.FormName() == "file" {
			break
		}
	}
	name, err = m.quarantine(part)
	if err != nil {
		var mbe *http.MaxBytesError
		if errors.As(err, &mbe) {
			writeError(w, http.StatusRequestEntityTooLarge, "too_large", "the file is larger than 2 GB")
			return "", "", false
		}
		a.cmsFail(w, r, err)
		return "", "", false
	}
	return name, uploadName(part.FileName()), true
}

// quarantine writes a file under a name of its own; the sender's name is
// metadata only. After an error nothing is left.
func (m *MediaOptions) quarantine(from io.Reader) (string, error) {
	if err := os.MkdirAll(m.Quarantine, 0o750); err != nil {
		return "", err
	}
	rnd := make([]byte, 16)
	_, _ = rand.Read(rnd)
	name := "up-" + hex.EncodeToString(rnd)
	root, err := os.OpenRoot(m.Quarantine)
	if err != nil {
		return "", err
	}
	defer func() { _ = root.Close() }()
	f, err := root.OpenFile(name, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0o600)
	if err != nil {
		return "", err
	}
	_, cerr := io.Copy(f, from)
	if err := errors.Join(cerr, f.Close()); err != nil {
		_ = root.Remove(name)
		return "", err
	}
	return name, nil
}

// discard removes a file of the quarantine; os.Root keeps the name inside it.
func (m *MediaOptions) discard(name string) {
	root, err := os.OpenRoot(m.Quarantine)
	if err != nil {
		return
	}
	_ = root.Remove(name)
	_ = root.Close()
}

// cmsMediaDrop takes a file without an item (mockup A02): the type comes
// from its first bytes, the draft is created for it. A file that is not
// allowed leaves nothing behind.
func (a *api) cmsMediaDrop(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	if !cms.CanEditKind(p.Role, domain.KindMedia) {
		a.cmsFail(w, r, cms.ErrForbidden)
		return
	}
	m := a.opts.Media
	if m == nil {
		writeError(w, http.StatusServiceUnavailable, "media_unavailable", "the media pipeline is not configured")
		return
	}
	name, orig, ok := a.receiveFile(w, r, m)
	if !ok {
		return
	}
	typ, _, err := media.Detect(filepath.Join(m.Quarantine, name))
	if errors.Is(err, media.ErrUnsupported) {
		err = cms.ErrFileType
	}
	var doc cms.ItemDoc
	if err == nil {
		doc, err = a.cms.DraftFromFile(r.Context(), p, orig, typ)
	}
	if err == nil {
		err = m.Enqueue(r.Context(), doc.ID, name, orig)
	}
	if err != nil {
		m.discard(name)
		a.cmsFail(w, r, err)
		return
	}
	a.cms.Record(r.Context(), p, "media_uploaded", "media", doc.ID, map[string]any{"file": orig})
	writeJSON(w, http.StatusCreated, doc)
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
	name, orig, ok := a.receiveFile(w, r, m)
	if !ok {
		return
	}
	if err := m.Enqueue(r.Context(), id, name, orig); err != nil {
		m.discard(name)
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

// cmsMediaThumb sends the picture of a media item in any workflow state, for
// lists and pickers of the CMS. Restricted and undecided material has no web
// version, so it has none here either.
func (a *api) cmsMediaThumb(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	if err := cms.Require(p, cms.ActRead); err != nil {
		a.cmsFail(w, r, err)
		return
	}
	m := a.opts.Media
	if m == nil || m.Thumb == nil {
		a.cmsFail(w, r, cms.ErrNotFound)
		return
	}
	width, _ := strconv.Atoi(r.URL.Query().Get("w"))
	bucket, key, err := m.Thumb(r.Context(), r.PathValue("id"), width)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	body, info, err := m.Store.Get(r.Context(), bucket, key, "")
	if err != nil {
		if errors.Is(err, storage.ErrNotFound) {
			err = cms.ErrNotFound
		}
		a.cmsFail(w, r, err)
		return
	}
	defer func() { _ = body.Close() }()
	h := w.Header()
	h.Set("Content-Type", info.ContentType)
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Security-Policy", "default-src 'none'; sandbox")
	h.Set("Cache-Control", "private, max-age=300")
	h.Set("Content-Length", strconv.FormatInt(info.Size, 10))
	_, _ = io.Copy(w, body)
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
	// An original the scanner could not take is for super admins only.
	if verdict, err := m.Scan(r.Context(), id); err != nil || (verdict == media.ScanTooLarge && p.Role != cms.RoleSuperAdmin) {
		a.cmsFail(w, r, cmp.Or(err, cms.ErrForbidden))
		return
	}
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
