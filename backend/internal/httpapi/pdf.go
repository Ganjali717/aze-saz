package httpapi

import (
	"errors"
	"io"
	"mime"
	"net/http"
	"regexp"
	"strconv"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/service"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
)

// oneRange is what the reader asks for; anything else gets the whole file.
var oneRange = regexp.MustCompile(`^bytes=(\d{1,15})-(\d{0,15})$`)

// pdfTime is how long one answer may take: 100 MB at 1 Mbit/s.
const pdfTime = 15 * time.Minute

// publicationPDF sends the full text of a publication, or a part of it. The
// file lies in the closed bucket of originals and has no address of its own:
// the rights are checked here on every request. ?download=1 saves it, with
// open rights only.
func (a *api) publicationPDF(w http.ResponseWriter, r *http.Request) {
	q, err := params(r, "download")
	if err != nil {
		fail(w, r, err)
		return
	}
	if v, sent := q["download"]; sent && v != "1" {
		fail(w, r, badParam("download must be 1"))
		return
	}
	slug, download := r.PathValue("slug"), q["download"] == "1"
	f, err := a.catalog.PublicationPDF(r.Context(), slug, download)
	if errors.Is(err, service.ErrNoDownload) {
		writeError(w, http.StatusForbidden, "forbidden", "this text can be read on the site only")
		return
	}
	if err != nil {
		fail(w, r, err)
		return
	}
	// With portal_only rights only the reader of the site gets the bytes: an
	// address opened in a tab would be a copy with a «save» button.
	if dest := r.Header.Get("Sec-Fetch-Dest"); dest != "" && dest != "empty" {
		if _, err := a.catalog.PublicationPDF(r.Context(), slug, true); err != nil {
			writeError(w, http.StatusForbidden, "forbidden", "this text can be read on the site only")
			return
		}
	}
	if a.opts.Media == nil {
		fail(w, r, service.ErrNotFound)
		return
	}
	rng := r.Header.Get("Range")
	if part := oneRange.FindStringSubmatch(rng); part == nil {
		rng = ""
	} else if start, err := strconv.ParseInt(part[1], 10, 64); err != nil || start >= f.Bytes {
		w.Header().Set("Content-Range", "bytes */"+strconv.FormatInt(f.Bytes, 10))
		writeError(w, http.StatusRequestedRangeNotSatisfiable, "bad_range", "the file is shorter")
		return
	}
	body, info, err := a.opts.Media.Store.Get(r.Context(), f.Bucket, f.Key, rng)
	if errors.Is(err, storage.ErrNotFound) {
		fail(w, r, service.ErrNotFound)
		return
	}
	if err != nil {
		fail(w, r, err)
		return
	}
	defer func() { _ = body.Close() }()
	if err := http.NewResponseController(w).SetWriteDeadline(time.Now().Add(pdfTime)); err != nil && !errors.Is(err, http.ErrNotSupported) {
		fail(w, r, err)
		return
	}
	h := w.Header()
	h.Set("Content-Type", "application/pdf")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Security-Policy", "default-src 'none'; sandbox")
	h.Set("Cross-Origin-Resource-Policy", "same-origin")
	h.Set("X-Robots-Tag", "noindex")
	h.Set("Cache-Control", "private, no-store")
	h.Set("Accept-Ranges", "bytes")
	h.Set("Content-Length", strconv.FormatInt(info.Size, 10))
	h.Set("Content-Disposition", "inline")
	if download {
		h.Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": slug + ".pdf"}))
	}
	status := http.StatusOK
	if info.ContentRange != "" {
		h.Set("Content-Range", info.ContentRange)
		status = http.StatusPartialContent
	}
	w.WriteHeader(status)
	_, _ = io.Copy(w, body)
}
