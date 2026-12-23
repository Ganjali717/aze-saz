package media_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
)

type stubScanner struct{ err error }

func (s *stubScanner) Scan(context.Context, string) error { return s.err }

func ytItem(id string, r domain.Rights) domain.MediaAsset {
	return domain.MediaAsset{Editorial: domain.Editorial{Rights: r}, ID: "media-yt", Kind: domain.MediaVideo, YouTube: &domain.YouTubeRef{ID: id}}
}

// The cover of a video is copied once by the worker and served from our
// bucket; files of an earlier upload stay, an older cover goes.
func TestYouTubePoster(t *testing.T) {
	p, st, r, q := setup(t)
	scan := &stubScanner{}
	p.Scanner = scan
	jpg := filepath.Join(t.TempDir(), "c.jpg")
	ffmpeg(t, "-f", "lavfi", "-i", "color=c=red:size=480x360", "-frames:v", "1", jpg)
	body, err := os.ReadFile(jpg)
	if err != nil {
		t.Fatal(err)
	}
	var asked []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		asked = append(asked, req.URL.Path)
		switch {
		case strings.Contains(req.URL.Path, "-aaaaaaaaa_"):
			_, _ = w.Write(body)
		case strings.Contains(req.URL.Path, "htmlhtmlhtm"):
			_, _ = w.Write([]byte("<html>"))
		case strings.Contains(req.URL.Path, "redirectred"):
			http.Redirect(w, req, "/vi/-aaaaaaaaa_/hqdefault.jpg", http.StatusFound)
		default:
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write(body) // YouTube's grey placeholder
		}
	}))
	defer srv.Close()
	thumbs := media.NewYouTubeThumbs()
	thumbs.Base = srv.URL
	ctx := context.Background()
	have := []domain.MediaFile{
		{Role: "original", Bucket: testBuckets.Masters, Key: "m/1/original.mp4"},
		{Role: "poster", Bucket: testBuckets.Public, Key: "m/1/poster.webp"},
		{Role: "poster", Variant: "ooooooooooo", Bucket: testBuckets.Public, Key: "m/2/youtube.webp"},
	}
	m := ytItem("-aaaaaaaaa_", domain.RightsOpen)
	if err := p.YouTubePoster(ctx, m, have, thumbs); err != nil {
		t.Fatal(err)
	}
	files := r.files[m.ID]
	if len(files) != 3 || files[0].Variant != "-aaaaaaaaa_" || files[0].Width != 480 || files[0].Mime != "image/webp" || files[0].Bucket != testBuckets.Public {
		t.Fatalf("files %+v", files)
	}
	if _, err := st.Head(ctx, testBuckets.Public, files[0].Key); err != nil {
		t.Fatal(err)
	}
	if len(asked) != 1 || asked[0] != "/vi/-aaaaaaaaa_/hqdefault.jpg" || strings.TrimSpace(r.jobs[m.ID]) != "ready" {
		t.Fatalf("asked %v, job %q", asked, r.jobs[m.ID])
	}

	urls := media.URLs{PublicBase: "https://cdn.example", Buckets: testBuckets, Now: time.Now,
		Files: func(context.Context, []string) (map[string][]domain.MediaFile, error) { return r.files, nil }}
	got, err := urls.For(ctx, []domain.MediaAsset{m})
	if err != nil || got[m.ID] == nil || got[m.ID].YouTubePoster != "https://cdn.example/"+files[0].Key || got[m.ID].Video != nil {
		t.Fatalf("urls %+v %v", got[m.ID], err)
	}
	// Another video: the old cover is not shown for it.
	if got, _ = urls.For(ctx, []domain.MediaAsset{ytItem("bbbbbbbbbbb", domain.RightsOpen)}); got[m.ID] != nil {
		t.Fatalf("cover of another video: %+v", got[m.ID])
	}

	// Not cleared by the scanner: nothing is stored.
	r.files = map[string][]domain.MediaFile{}
	stored := len(st.Keys())
	for name, c := range map[string]struct {
		s    media.Scanner
		want string
	}{
		"no scanner": {nil, "scanning"}, "no answer": {&stubScanner{media.ErrScanPending}, "scanning"}, "infected": {&stubScanner{media.ErrInfected}, "failed"},
	} {
		p.Scanner = c.s
		if err := p.YouTubePoster(ctx, m, nil, thumbs); err == nil || !strings.HasPrefix(r.jobs[m.ID], c.want) || len(r.files) != 0 || len(st.Keys()) != stored {
			t.Errorf("%s: err %v, job %q, files %v", name, err, r.jobs[m.ID], r.files)
		}
	}
	p.Scanner = scan
	for name, bad := range map[string]domain.MediaAsset{
		"404": ytItem("goneggoneee", domain.RightsOpen), "not a picture": ytItem("htmlhtmlhtm", domain.RightsOpen),
		"redirect": ytItem("redirectred", domain.RightsOpen), "bad id": ytItem("../../etc/x", domain.RightsOpen),
		"not open": ytItem("-aaaaaaaaa_", domain.RightsPortalOnly), "no video": {ID: "media-yt"},
	} {
		if err := p.YouTubePoster(ctx, bad, nil, thumbs); err == nil || !strings.HasPrefix(r.jobs["media-yt"], "failed") || len(r.files) != 0 {
			t.Errorf("%s: err %v, job %q", name, err, r.jobs["media-yt"])
		}
	}
	if left, _ := os.ReadDir(q); len(left) != 0 {
		t.Errorf("work files left: %v", left)
	}
}
