// Package media is the upload pipeline of M3.5 (SECURITY.md §5): a file
// enters the quarantine directory, its type is taken from magic bytes,
// audio, video and pictures are re-encoded by ffmpeg (which drops anything
// embedded), files kept as they are (PDF) go through ClamAV, and the
// results go to the bucket that matches the item's rights.
package media

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"os"
)

// Type is what a file is, by its content.
type Type string

const (
	TypeAudio Type = "audio"
	TypeVideo Type = "video"
	TypeImage Type = "image"
	TypePDF   Type = "pdf"
)

// ErrUnsupported is returned for a file outside the allowlist.
var ErrUnsupported = errors.New("media: file type is not allowed")

// Detect reads the first bytes of path and returns the type and a short
// format name. The allowlist is SECURITY.md §5: jpg, png, webp, pdf, mp3,
// m4a, wav, flac, mp4, plus ogg/opus/webm, the formats of Wikimedia Commons.
func Detect(path string) (Type, string, error) {
	f, err := os.Open(path) // #nosec G304 -- server-generated quarantine path
	if err != nil {
		return "", "", err
	}
	defer func() { _ = f.Close() }()
	head := make([]byte, 64)
	n, err := io.ReadFull(f, head)
	if err != nil && !errors.Is(err, io.ErrUnexpectedEOF) {
		return "", "", fmt.Errorf("media: read header: %w", err)
	}
	return DetectBytes(head[:n])
}

// DetectBytes is Detect for the first bytes of a file (64 are enough).
func DetectBytes(h []byte) (Type, string, error) {
	has := func(off int, sig string) bool {
		return len(h) >= off+len(sig) && bytes.Equal(h[off:off+len(sig)], []byte(sig))
	}
	switch {
	case has(0, "\xff\xd8\xff"):
		return TypeImage, "jpeg", nil
	case has(0, "\x89PNG\r\n\x1a\n"):
		return TypeImage, "png", nil
	case has(0, "RIFF") && has(8, "WEBP"):
		return TypeImage, "webp", nil
	case has(0, "%PDF-"):
		return TypePDF, "pdf", nil
	case has(0, "ID3") || (len(h) > 1 && h[0] == 0xff && h[1]&0xe0 == 0xe0):
		return TypeAudio, "mp3", nil
	case has(0, "RIFF") && has(8, "WAVE"):
		return TypeAudio, "wav", nil
	case has(0, "fLaC"):
		return TypeAudio, "flac", nil
	case has(0, "OggS"):
		// Ogg holds audio (Vorbis, Opus) or video (Theora); ffprobe decides.
		return TypeAudio, "ogg", nil
	case has(0, "\x1a\x45\xdf\xa3"):
		return TypeVideo, "webm", nil
	case has(4, "ftyp"):
		brand := string(h[8:min(12, len(h))])
		if brand == "M4A " || brand == "M4B " {
			return TypeAudio, "m4a", nil
		}
		return TypeVideo, "mp4", nil
	}
	return "", "", ErrUnsupported
}
