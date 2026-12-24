package media_test

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
)

// A whole file with junk before the first frame goes through.
func TestPipelineMP3AfterJunk(t *testing.T) {
	p, _, _, q := setup(t)
	mp3 := filepath.Join(q, "clean.mp3")
	ffmpeg(t, "-f", "lavfi", "-i", "sine=duration=3", "-c:a", "libmp3lame", "-id3v2_version", "0", "-write_xing", "0", mp3)
	clean, err := os.ReadFile(mp3)
	if err != nil {
		t.Fatal(err)
	}
	junk := make([]byte, 626)
	junk[0] = 0xff
	if err := os.WriteFile(filepath.Join(q, "junk.mp3"), append(junk, clean...), 0o600); err != nil {
		t.Fatal(err)
	}
	res, err := p.Process(context.Background(), "media-j", domain.RightsOpen, "junk.mp3", "junk.mp3")
	if err != nil || res.Type != media.TypeAudio || roles(res.Files) != "original:t-masters,audio:t-public" {
		t.Fatalf("%v %+v", err, res)
	}
	if d := res.Files[1].DurationSec; d < 2.5 || d > 3.6 {
		t.Fatalf("duration %f", d)
	}
}
