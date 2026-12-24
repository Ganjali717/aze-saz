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

// HeadSize is how much of a file Detect looks at: an mp3 may begin with junk
// (padding, a broken tag), its first frame comes later.
const HeadSize = 64 << 10

// Detect reads the first bytes of path and returns the type and a short
// format name. The allowlist is SECURITY.md §5: jpg, png, webp, pdf, mp3,
// m4a, wav, flac, mp4, plus ogg/opus/webm, the formats of Wikimedia Commons.
func Detect(path string) (Type, string, error) {
	f, err := os.Open(path) // #nosec G304 -- server-generated quarantine path
	if err != nil {
		return "", "", err
	}
	defer func() { _ = f.Close() }()
	head := make([]byte, HeadSize)
	n, err := io.ReadFull(f, head)
	if err != nil && !errors.Is(err, io.ErrUnexpectedEOF) {
		return "", "", fmt.Errorf("media: read header: %w", err)
	}
	return DetectBytes(head[:n])
}

// DetectBytes is Detect for the first HeadSize bytes of a file.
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
	case !foreign(h) && laterMP3(h):
		return TypeAudio, "mp3", nil
	}
	return "", "", ErrUnsupported
}

// foreign files are programs, archives and texts: an mp3 packed inside one
// does not make it an mp3.
func foreign(h []byte) bool {
	h = bytes.TrimLeft(bytes.TrimPrefix(h, []byte("\xef\xbb\xbf")), " \t\r\n")
	for _, sig := range []string{"MZ", "PK", "\x7fELF", "Rar!", "7z\xbc\xaf", "\x1f\x8b", "BZh", "\xfd7zXZ", "\xca\xfe\xba\xbe", "\xcf\xfa\xed\xfe", "<", "#!", "{", "[", "\xd0\xcf\x11\xe0"} {
		if bytes.HasPrefix(h, []byte(sig)) {
			return true
		}
	}
	return false
}

// laterMP3 finds an ID3 tag or two MPEG audio frames in a row, of the same
// kind, after the start of the file.
func laterMP3(h []byte) bool {
	for i := 1; i+4 <= len(h); i++ {
		if h[i] == 'I' && len(h) >= i+10 && string(h[i:i+3]) == "ID3" && h[i+3] >= 2 && h[i+3] <= 4 && h[i+4] != 0xff &&
			(h[i+6]|h[i+7]|h[i+8]|h[i+9])&0x80 == 0 {
			return true
		}
		n, ok := mpegFrame(h[i:])
		if !ok || len(h) < i+n+4 {
			continue
		}
		// Version, layer and sampling rate never change within a file.
		if _, ok := mpegFrame(h[i+n:]); ok && h[i+1]&0xfe == h[i+n+1]&0xfe && h[i+2]&0x0c == h[i+n+2]&0x0c {
			return true
		}
	}
	return false
}

var (
	// kbit/s by index 1–14: MPEG 1 layers I, II, III; MPEG 2 layer I; layers II and III.
	bitrates = [5][15]int{
		{0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448},
		{0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384},
		{0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320},
		{0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256},
		{0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160},
	}
	sampleRates = [3]int{44100, 48000, 32000} // MPEG 1; half for 2, a quarter for 2.5
)

// mpegFrame reads the header of an MPEG audio frame and gives its length.
func mpegFrame(h []byte) (int, bool) {
	if len(h) < 4 || h[0] != 0xff || h[1]&0xe0 != 0xe0 {
		return 0, false
	}
	version, layer := h[1]>>3&3, 4-int(h[1]>>1&3) // version 0: 2.5, 2: 2, 3: 1
	rate, sampling, pad := int(h[2]>>4), int(h[2]>>2&3), int(h[2]>>1&1)
	if version == 1 || layer == 4 || rate == 0 || rate == 15 || sampling == 3 || h[3]&3 == 2 {
		return 0, false
	}
	table, hz := layer-1, sampleRates[sampling]
	if version != 3 {
		table, hz = min(2+layer, 4), hz/2
		if version == 0 {
			hz /= 2
		}
	}
	kbit := bitrates[table][rate]
	switch {
	case layer == 1:
		return (12*kbit*1000/hz + pad) * 4, true
	case layer == 3 && version != 3:
		return 72*kbit*1000/hz + pad, true
	}
	return 144*kbit*1000/hz + pad, true
}
