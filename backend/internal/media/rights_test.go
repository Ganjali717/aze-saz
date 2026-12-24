package media_test

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

func asset(id string, r domain.Rights) domain.MediaAsset {
	return domain.MediaAsset{ID: id, Editorial: domain.Editorial{Rights: r}}
}

// Files uploaded while the rights were not known follow every later change,
// without another upload (Ganjali 24.12).
func TestFitRights(t *testing.T) {
	p, st, r, q := setup(t)
	ctx := context.Background()
	ffmpeg(t, "-f", "lavfi", "-i", "sine=duration=2", filepath.Join(q, "a.wav"))
	ffmpeg(t, "-f", "lavfi", "-i", "testsrc=duration=2:size=320x180:rate=12", "-c:v", "libx264", "-pix_fmt", "yuv420p", filepath.Join(q, "v.mp4"))
	outside := func() (n int) {
		for _, k := range st.Keys() {
			if !strings.HasPrefix(k, testBuckets.Masters+"/") {
				n++
			}
		}
		return n
	}
	fit := func(id string, rights domain.Rights, want string) {
		t.Helper()
		if err := p.FitRights(ctx, asset(id, rights), r.files[id]); err != nil {
			t.Fatal(err)
		}
		if got := roles(r.files[id]); got != want || r.jobs[id] != "ready " {
			t.Fatalf("%s %s: %s (%s)", id, rights, got, r.jobs[id])
		}
	}
	for id, f := range map[string]string{"a": "a.wav", "v": "v.mp4"} {
		if _, err := p.Process(ctx, id, domain.RightsUnknown, f, f); err != nil {
			t.Fatal(err)
		}
	}
	if outside() != 0 {
		t.Fatal("something is outside the masters before the rights are known")
	}

	fit("a", domain.RightsOpen, "original:t-masters,audio:t-public")
	if a := r.files["a"][1]; a.MediaID != "a" || a.DurationSec < 1.5 || len(a.Peaks) != 400 || a.Key != filepath.Dir(r.files["a"][0].Key)+"/audio.m4a" {
		t.Fatalf("audio: %+v", a)
	}
	fit("a", domain.RightsPortalOnly, "original:t-masters,audio:t-protected")
	fit("a", domain.RightsUnknown, "original:t-masters")
	fit("v", domain.RightsPortalOnly, "original:t-masters,hls:t-protected,poster:t-protected")
	if outside() < 4 { // two playlists, a segment, the poster
		t.Fatalf("%d files of the video", outside())
	}
	fit("v", domain.RightsRestricted, "original:t-masters")
	if n := outside(); n != 0 {
		t.Fatalf("%d copies left for visitors: %v", n, st.Keys())
	}

	// The same file as two items is stored once: one of them may close.
	r.files["b"] = slices.Clone(r.files["a"])
	fit("a", domain.RightsOpen, "original:t-masters,audio:t-public")
	fit("b", domain.RightsOpen, "original:t-masters,audio:t-public")
	fit("b", domain.RightsRestricted, "original:t-masters")
	if outside() != 1 {
		t.Fatal("the copy the other item shows is gone")
	}
	fit("a", domain.RightsRestricted, "original:t-masters")
	if outside() != 0 {
		t.Fatal("the last copy stayed")
	}
	if left, _ := os.ReadDir(q); len(left) != 0 {
		t.Fatalf("left in the quarantine: %v", left)
	}

	// The original is gone: an error the editor sees, nothing is listed.
	if err := st.Delete(ctx, testBuckets.Masters, r.files["a"][0].Key); err != nil {
		t.Fatal(err)
	}
	if err := p.FitRights(ctx, asset("a", domain.RightsOpen), r.files["a"]); err == nil || !strings.HasPrefix(r.jobs["a"], "failed") || len(r.files["a"]) != 1 {
		t.Fatalf("without an original: %v %s", err, r.jobs["a"])
	}
}
