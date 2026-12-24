package media_test

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
)

type repo struct {
	mu    sync.Mutex
	files map[string][]domain.MediaFile
	jobs  map[string]string
	scans map[string]string
}

func (r *repo) SetScan(_ context.Context, id, v string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.scans[id] = v
	return nil
}

func (r *repo) ReplaceFiles(_ context.Context, id string, f []domain.MediaFile) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.files[id] = f
	return nil
}

func (r *repo) InUse(_ context.Context, bucket string, keys []string, except string) (map[string]bool, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := map[string]bool{}
	for id, fs := range r.files {
		for _, f := range fs {
			if id != except && f.Bucket == bucket && slices.Contains(keys, f.Key) {
				out[f.Key] = true
			}
		}
	}
	return out, nil
}

func (r *repo) SetJob(_ context.Context, id, status, msg, _, _ string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.jobs[id] = status + " " + msg
	return nil
}

func ffmpeg(t *testing.T, args ...string) {
	t.Helper()
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		if os.Getenv("CI") != "" {
			t.Fatal("ffmpeg is required in CI")
		}
		t.Skip("ffmpeg not installed")
	}
	cmd := exec.Command("ffmpeg", append([]string{"-nostdin", "-loglevel", "error", "-y"}, args...)...)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("ffmpeg %v: %v %s", args, err, out)
	}
}

func setup(t *testing.T) (*media.Pipeline, *storage.Fake, *repo, string) {
	q := t.TempDir()
	st := storage.NewFake()
	r := &repo{files: map[string][]domain.MediaFile{}, jobs: map[string]string{}, scans: map[string]string{}}
	return &media.Pipeline{Store: st, Buckets: testBuckets, Repo: r, Quarantine: q, Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}, st, r, q
}

func roles(fs []domain.MediaFile) string {
	var out []string
	for _, f := range fs {
		out = append(out, f.Role+":"+f.Bucket)
	}
	return strings.Join(out, ",")
}

func TestPipelineAudioVideoImage(t *testing.T) {
	p, st, r, q := setup(t)
	ctx := context.Background()
	ffmpeg(t, "-f", "lavfi", "-i", "sine=frequency=440:duration=3", filepath.Join(q, "a.wav"))
	ffmpeg(t, "-f", "lavfi", "-i", "testsrc=duration=3:size=640x360:rate=24", "-f", "lavfi", "-i", "sine=duration=3",
		"-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", filepath.Join(q, "v.mp4"))
	ffmpeg(t, "-f", "lavfi", "-i", "testsrc=size=800x600", "-frames:v", "1", filepath.Join(q, "i.png"))

	res, err := p.Process(ctx, "media-a", domain.RightsOpen, "a.wav", "song.wav")
	if err != nil {
		t.Fatal(err)
	}
	if res.Type != media.TypeAudio || roles(res.Files) != "original:t-masters,audio:t-public" {
		t.Fatalf("audio: %s %s", res.Type, roles(res.Files))
	}
	if len(res.Files[1].Peaks) != 400 || res.Files[1].DurationSec < 2.5 {
		t.Fatalf("peaks %d duration %f", len(res.Files[1].Peaks), res.Files[1].DurationSec)
	}
	if _, err := os.Stat(filepath.Join(q, "a.wav")); !os.IsNotExist(err) {
		t.Fatal("quarantine file left behind")
	}

	res, err = p.Process(ctx, "media-v", domain.RightsPortalOnly, "v.mp4", "clip.mp4")
	if err != nil {
		t.Fatal(err)
	}
	if roles(res.Files) != "original:t-masters,hls:t-protected,poster:t-protected" {
		t.Fatalf("video: %s", roles(res.Files))
	}
	var segs int
	for _, k := range st.Keys() {
		if strings.HasSuffix(k, ".ts") {
			segs++
		}
		if strings.Contains(k, "720p") {
			t.Fatal("720p made from a 360p source")
		}
	}
	if segs == 0 {
		t.Fatal("no HLS segments stored")
	}

	res, err = p.Process(ctx, "media-i", domain.RightsOpen, "i.png", "photo.png")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(roles(res.Files), "image:t-public") {
		t.Fatalf("image: %s", roles(res.Files))
	}
	for _, f := range res.Files {
		if f.Role == "image" && f.Width > 800 {
			t.Fatalf("upscaled to %d", f.Width)
		}
	}
	if r.jobs["media-i"] != "ready " {
		t.Fatalf("job: %q", r.jobs["media-i"])
	}
}

// Restricted material keeps only the master; nothing goes to a web bucket.
func TestPipelineRestrictedKeepsMasterOnly(t *testing.T) {
	p, st, _, q := setup(t)
	ffmpeg(t, "-f", "lavfi", "-i", "sine=duration=1", filepath.Join(q, "r.wav"))
	res, err := p.Process(context.Background(), "media-r", domain.RightsRestricted, "r.wav", "r.wav")
	if err != nil {
		t.Fatal(err)
	}
	if roles(res.Files) != "original:t-masters" {
		t.Fatalf("restricted: %s", roles(res.Files))
	}
	for _, k := range st.Keys() {
		if !strings.HasPrefix(k, testBuckets.Masters+"/") {
			t.Fatalf("restricted object outside masters: %s", k)
		}
	}
}

// A file outside the allowlist, or one disguised by its extension, is refused.
func TestPipelineRejectsByMagicBytes(t *testing.T) {
	p, _, r, q := setup(t)
	if err := os.WriteFile(filepath.Join(q, "x.mp3"), []byte("#!/bin/sh\necho pwned\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := p.Process(context.Background(), "media-x", domain.RightsOpen, "x.mp3", "x.mp3"); err == nil {
		t.Fatal("script accepted")
	}
	if !strings.HasPrefix(r.jobs["media-x"], "failed") {
		t.Fatalf("job: %q", r.jobs["media-x"])
	}
	if err := os.WriteFile(filepath.Join(q, "d.pdf"), []byte("%PDF-1.4\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := p.Process(context.Background(), "media-d", domain.RightsOpen, "d.pdf", "d.pdf"); !errors.Is(err, media.ErrScanPending) {
		t.Fatalf("PDF without a virus scanner: %v", err)
	}
}

// Fail-closed (EM/Infra I3): without a scanner, or when the scanner does not
// answer, a PDF stays in the quarantine as «scanning» and nothing of it is
// stored; infected is rejected; clean is stored.
func TestScanFailClosed(t *testing.T) {
	p, st, r, q := setup(t)
	ctx := context.Background()
	write := func(name string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(q, name), []byte("%PDF-1.4\n%%EOF\n"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	nothingStored := func(what string) {
		t.Helper()
		if keys := st.Keys(); len(keys) != 0 {
			t.Fatalf("%s: stored %v", what, keys)
		}
	}

	// No scanner configured.
	p.Scanner = nil
	write("n.pdf")
	if _, err := p.Process(ctx, "media-n", domain.RightsOpen, "n.pdf", "n.pdf"); !errors.Is(err, media.ErrScanPending) {
		t.Fatalf("no scanner: %v", err)
	}
	if !strings.HasPrefix(r.jobs["media-n"], "scanning") {
		t.Fatalf("job: %q", r.jobs["media-n"])
	}
	if _, err := os.Stat(filepath.Join(q, "n.pdf")); err != nil {
		t.Fatal("pending file left the quarantine")
	}
	nothingStored("no scanner")

	// Scan directory with no helper behind it: timeout.
	dir := t.TempDir()
	for _, d := range []string{"in", "out"} {
		if err := os.Mkdir(filepath.Join(dir, d), 0o750); err != nil {
			t.Fatal(err)
		}
	}
	p.Scanner = media.ScanDir{Dir: dir, Timeout: 300 * time.Millisecond, Poll: 20 * time.Millisecond}
	write("s.pdf")
	if _, err := p.Process(ctx, "media-s", domain.RightsOpen, "s.pdf", "s.pdf"); !errors.Is(err, media.ErrScanPending) {
		t.Fatalf("silent scanner: %v", err)
	}
	if !strings.HasPrefix(r.jobs["media-s"], "scanning") {
		t.Fatalf("job: %q", r.jobs["media-s"])
	}
	if left, _ := os.ReadDir(filepath.Join(dir, "in")); len(left) != 0 {
		t.Fatal("scan-dir input left behind after the timeout")
	}
	nothingStored("silent scanner")

	// A helper that answers: infected, then clean.
	answer := func(status string) {
		go func() {
			for i := 0; i < 200; i++ {
				ents, _ := os.ReadDir(filepath.Join(dir, "in"))
				for _, e := range ents {
					if strings.HasPrefix(e.Name(), ".") {
						continue
					}
					_ = os.Remove(filepath.Join(dir, "in", e.Name()))
					_ = os.WriteFile(filepath.Join(dir, "out", e.Name()+".json"), []byte(`{"status":"`+status+`","signature":"Eicar-Test-Signature"}`), 0o600)
					return
				}
				time.Sleep(10 * time.Millisecond)
			}
		}()
	}
	p.Scanner = media.ScanDir{Dir: dir, Timeout: 5 * time.Second, Poll: 20 * time.Millisecond}
	write("i.pdf")
	answer("infected")
	if _, err := p.Process(ctx, "media-i", domain.RightsOpen, "i.pdf", "i.pdf"); !errors.Is(err, media.ErrInfected) {
		t.Fatalf("infected: %v", err)
	}
	if !strings.HasPrefix(r.jobs["media-i"], "failed") {
		t.Fatalf("job: %q", r.jobs["media-i"])
	}
	nothingStored("infected")
	write("c.pdf")
	answer("clean")
	if _, err := p.Process(ctx, "media-c", domain.RightsOpen, "c.pdf", "c.pdf"); err != nil {
		t.Fatalf("clean: %v", err)
	}
	if len(st.Keys()) == 0 {
		t.Fatal("clean PDF not stored")
	}
}
