package media

import (
	"bufio"
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// Probe is what ffprobe says about a file.
type Probe struct {
	Duration float64
	HasVideo bool
	HasAudio bool
	Width    int
	Height   int
}

// tool runs ffmpeg or ffprobe with a time limit and without network
// protocols: inputs and outputs are local files only.
func tool(ctx context.Context, timeout time.Duration, name string, args ...string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	if name == "ffmpeg" && len(args) > 0 {
		// Memory budget (M4.1): at most 2 threads for decoding, filters and
		// encoding; the option goes right before the output.
		last := len(args) - 1
		args = append(append(append([]string{}, args[:last]...), "-threads", "2", "-filter_threads", "2"), args[last])
	}
	cmd := exec.CommandContext(ctx, name, args...) // #nosec G204 -- fixed binaries, server-generated paths
	var out, errb bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &errb
	if err := cmd.Run(); err != nil {
		msg := errb.String()
		if len(msg) > 400 {
			msg = msg[len(msg)-400:]
		}
		return nil, fmt.Errorf("media: %s failed: %w: %s", name, err, strings.TrimSpace(msg))
	}
	return out.Bytes(), nil
}

var base = []string{"-nostdin", "-hide_banner", "-loglevel", "error", "-protocol_whitelist", "file,pipe"}

// ProbeFile reads duration, streams and size.
func ProbeFile(ctx context.Context, path string) (Probe, error) {
	out, err := tool(ctx, time.Minute, "ffprobe", "-v", "error", "-protocol_whitelist", "file", "-print_format", "json",
		"-show_format", "-show_streams", path)
	if err != nil {
		return Probe{}, err
	}
	var v struct {
		Format struct {
			Duration string `json:"duration"`
		} `json:"format"`
		Streams []struct {
			CodecType   string `json:"codec_type"`
			Width       int    `json:"width"`
			Height      int    `json:"height"`
			Disposition struct {
				AttachedPic int `json:"attached_pic"`
			} `json:"disposition"`
		} `json:"streams"`
	}
	if err := json.Unmarshal(out, &v); err != nil {
		return Probe{}, fmt.Errorf("media: ffprobe output: %w", err)
	}
	p := Probe{}
	p.Duration, _ = strconv.ParseFloat(v.Format.Duration, 64)
	for _, s := range v.Streams {
		switch {
		case s.CodecType == "audio":
			p.HasAudio = true
		case s.CodecType == "video" && s.Disposition.AttachedPic == 0:
			p.HasVideo = true
			p.Width, p.Height = s.Width, s.Height
		}
	}
	return p, nil
}

// Audio re-encodes to AAC 128k in M4A (faststart), metadata dropped.
func Audio(ctx context.Context, in, out string) error {
	_, err := tool(ctx, 20*time.Minute, "ffmpeg", append(base, "-i", in, "-map", "0:a:0", "-vn", "-map_metadata", "-1",
		"-c:a", "aac", "-b:a", "128k", "-ac", "2", "-ar", "44100", "-movflags", "+faststart", "-y", out)...)
	return err
}

// Peaks decodes the audio to 8 kHz mono and returns n normalised maxima.
// The PCM goes to a temporary file next to the input and is read in one
// buffered pass (M4.1: an hour of audio is ~57 MB of PCM, never held in
// memory).
func Peaks(ctx context.Context, in string, n int) ([]float64, error) {
	tmp, err := os.CreateTemp(filepath.Dir(in), ".peaks-*.pcm")
	if err != nil {
		return nil, err
	}
	pcm := tmp.Name()
	_ = tmp.Close()
	defer func() { _ = os.Remove(pcm) }()
	if _, err := tool(ctx, 10*time.Minute, "ffmpeg", append(base, "-i", in, "-map", "0:a:0", "-ac", "1", "-ar", "8000",
		"-f", "s16le", "-acodec", "pcm_s16le", "-y", pcm)...); err != nil {
		return nil, err
	}
	f, err := os.Open(pcm) // #nosec G304 -- our own temporary file
	if err != nil {
		return nil, err
	}
	defer func() { _ = f.Close() }()
	st, err := f.Stat()
	if err != nil {
		return nil, err
	}
	samples := int(st.Size() / 2)
	if samples == 0 {
		return nil, errors.New("media: no audio samples")
	}
	peaks := make([]float64, n)
	per := max(1, samples/n)
	top := 0.0
	r := bufio.NewReaderSize(f, 64<<10)
	var b [2]byte
	for j := 0; j < samples; j++ {
		if _, err := io.ReadFull(r, b[:]); err != nil {
			return nil, err
		}
		i := min(j/per, n-1)
		v := math.Abs(float64(int16(binary.LittleEndian.Uint16(b[:])))) // #nosec G115 -- PCM sample bits
		peaks[i] = max(peaks[i], v)
		top = max(top, v)
	}
	for i := range peaks {
		if top > 0 {
			peaks[i] = math.Round(peaks[i]/top*100) / 100
		}
	}
	return peaks, nil
}

// Rendition is one HLS quality.
type Rendition struct {
	Name      string // 480p, 720p
	Height    int
	Bandwidth int
}

// Renditions of EM M3.5: 480p and 720p, 10-second segments.
var Renditions = []Rendition{{"480p", 480, 1_400_000}, {"720p", 720, 2_800_000}}

// HLS writes <dir>/<rendition>/index.m3u8 with segments and
// <dir>/master.m3u8. Renditions taller than the source are skipped (the
// smallest is always made).
func HLS(ctx context.Context, in, dir string, srcHeight int, hasAudio bool) ([]Rendition, error) {
	var made []Rendition
	for i, r := range Renditions {
		if i > 0 && srcHeight > 0 && srcHeight < r.Height {
			continue
		}
		sub := filepath.Join(dir, r.Name)
		if err := os.MkdirAll(sub, 0o750); err != nil {
			return nil, err
		}
		args := append([]string{}, base...)
		args = append(args, "-i", in, "-map", "0:v:0")
		if hasAudio {
			args = append(args, "-map", "0:a:0", "-c:a", "aac", "-b:a", "128k", "-ac", "2")
		}
		args = append(args, "-map_metadata", "-1", "-vf", fmt.Sprintf("scale=-2:%d", r.Height),
			"-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-profile:v", "main", "-pix_fmt", "yuv420p",
			"-g", "48", "-keyint_min", "48", "-sc_threshold", "0",
			"-f", "hls", "-hls_time", "10", "-hls_playlist_type", "vod",
			"-hls_segment_filename", filepath.Join(sub, "seg_%05d.ts"), "-y", filepath.Join(sub, "index.m3u8"))
		if _, err := tool(ctx, 60*time.Minute, "ffmpeg", args...); err != nil {
			return nil, err
		}
		made = append(made, r)
	}
	var m strings.Builder
	m.WriteString("#EXTM3U\n#EXT-X-VERSION:3\n")
	for _, r := range made {
		fmt.Fprintf(&m, "#EXT-X-STREAM-INF:BANDWIDTH=%d,RESOLUTION=%dx%d\n%s/index.m3u8\n", r.Bandwidth, r.Height*16/9, r.Height, r.Name)
	}
	return made, os.WriteFile(filepath.Join(dir, "master.m3u8"), []byte(m.String()), 0o600)
}

// Poster takes a frame at 1 s (or the first) as WebP, 1280 px wide at most.
func Poster(ctx context.Context, in, out string, duration float64) error {
	at := "1"
	if duration < 2 {
		at = "0"
	}
	_, err := tool(ctx, 2*time.Minute, "ffmpeg", append(base, "-ss", at, "-i", in, "-frames:v", "1", "-map_metadata", "-1",
		"-vf", "scale='min(1280,iw)':-2", "-c:v", "libwebp", "-quality", "80", "-y", out)...)
	return err
}

// ImageWidths of EM M3.5.
var ImageWidths = []int{320, 640, 1280}

// Image writes WebP and AVIF at width w (never upscaled); EXIF is dropped
// by the re-encode.
func Image(ctx context.Context, in, outWebP, outAVIF string, w int) error {
	scale := fmt.Sprintf("scale='min(%d,iw)':-2", w)
	if _, err := tool(ctx, 5*time.Minute, "ffmpeg", append(base, "-i", in, "-frames:v", "1", "-map_metadata", "-1",
		"-vf", scale, "-c:v", "libwebp", "-quality", "80", "-y", outWebP)...); err != nil {
		return err
	}
	_, err := tool(ctx, 10*time.Minute, "ffmpeg", append(base, "-i", in, "-frames:v", "1", "-map_metadata", "-1",
		"-vf", scale+",format=yuv420p", "-c:v", "libaom-av1", "-still-picture", "1", "-crf", "34", "-cpu-used", "6", "-y", outAVIF)...)
	return err
}

// WebImage writes one WebP at most w px wide (never upscaled); EXIF and
// other metadata are dropped by the re-encode.
func WebImage(ctx context.Context, in, out string, w int) error {
	_, err := tool(ctx, 5*time.Minute, "ffmpeg", append(base, "-i", in, "-frames:v", "1", "-map_metadata", "-1",
		"-vf", fmt.Sprintf("scale='min(%d,iw)':-2", w), "-c:v", "libwebp", "-quality", "82", "-y", out)...)
	return err
}

// ImageSize reads the width and height of a picture.
func ImageSize(ctx context.Context, path string) (int, int, error) {
	p, err := ProbeFile(ctx, path)
	return p.Width, p.Height, err
}

// copyFile is used for originals kept as they are.
func copyFile(src, dst string) error {
	in, err := os.Open(src) // #nosec G304 -- server-generated path
	if err != nil {
		return err
	}
	defer func() { _ = in.Close() }()
	out, err := os.Create(dst) // #nosec G304 -- server-generated path
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		_ = out.Close()
		return err
	}
	return out.Close()
}
