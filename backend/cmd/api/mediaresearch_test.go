package main

import (
	"context"
	"errors"
	"image"
	"image/png"
	"io"
	"log/slog"
	"os"
	"os/exec"
	"reflect"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
)

func TestResearchImageKey(t *testing.T) {
	a := researchImageKey("https://upload.wikimedia.org/a.jpg")
	if a != researchImageKey("https://upload.wikimedia.org/a.jpg") || a == researchImageKey("https://upload.wikimedia.org/b.jpg") ||
		!strings.HasPrefix(a, "research/images/") || !strings.HasSuffix(a, ".webp") || a != strings.ToLower(a) {
		t.Fatalf("key %q", a)
	}
}

func TestCommonsHostOnly(t *testing.T) {
	for raw, want := range map[string]bool{
		"https://upload.wikimedia.org/wikipedia/commons/x.jpg":                       true,
		"https://thumb.wikimedia.org/wikipedia/commons/thumb/x.svg/1920px-x.svg.png": true,
		"http://upload.wikimedia.org/x.jpg":                                          false,
		"https://upload.wikimedia.org.evil.example/x.jpg":                            false,
		"https://example.org/x.jpg":                                                  false,
		"file:///etc/passwd":                                                         false,
	} {
		if commonsHost(raw) != want {
			t.Errorf("%s: want %v", raw, want)
		}
	}
}

// The api image has no ffmpeg: the command says where to run it, before it
// touches the database or the network.
func TestMediaResearchNeedsFFmpeg(t *testing.T) {
	t.Setenv("PATH", t.TempDir())
	err := mediaCmd(context.Background(), config.Config{Env: config.EnvStaging}, slog.New(slog.DiscardHandler), []string{"research"})
	if err == nil || !strings.Contains(err.Error(), "media-worker") || !strings.Contains(err.Error(), "ffmpeg") {
		t.Fatalf("error %v", err)
	}
}

func researchImage(id string) domain.Image {
	return domain.Image{
		Editorial: domain.Editorial{Rights: domain.RightsOpen}, ID: id, File: id + ".jpg", Licenses: []string{"CC0"},
		URL: "https://upload.wikimedia.org/wikipedia/commons/" + id + ".jpg",
	}
}

// TestImageMirror: every outcome in one run. Errors in the middle do not
// stop it, and a second run downloads only what failed.
func TestImageMirror(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg is not installed")
	}
	const base = "https://media.example/"
	thumb := func(name string) media.CommonsImage {
		return media.CommonsImage{ThumbURL: "https://thumb.wikimedia.org/" + name, MIME: "image/jpeg", License: "cc-by-4.0"}
	}
	commons := map[string]media.CommonsImage{
		"broken.jpg": thumb("broken"), "notimage.jpg": thumb("notimage"), "nosave.jpg": thumb("nosave"), "good.jpg": thumb("good"),
		"stored.jpg": thumb("stored"), "fairuse.jpg": {ThumbURL: "https://upload.wikimedia.org/fairuse", MIME: "image/jpeg", License: "fair use"},
		"evil.jpg":  {ThumbURL: "https://example.org/x.png", MIME: "image/jpeg", License: "pd"},
		"flag.svg":  {ThumbURL: "https://thumb.wikimedia.org/flag.svg.png", URL: "https://upload.wikimedia.org/flag.svg", MIME: "image/svg+xml", License: "pd"},
		"plain.svg": {URL: "https://upload.wikimedia.org/plain.svg", MIME: "image/svg+xml", License: "pd"},
	}
	var images []domain.Image
	for _, id := range []string{"broken", "notimage", "nosave", "evil", "missing", "edited", "stored", "good", "fairuse", "azwiki"} {
		images = append(images, researchImage(id))
	}
	for _, id := range []string{"flag", "plain"} {
		im := researchImage(id)
		im.File = id + ".svg"
		images = append(images, im)
	}
	closed, unlicensed, foreign, ours := researchImage("closed"), researchImage("unlicensed"), researchImage("foreign"), researchImage("ours")
	closed.Rights, unlicensed.Licenses = domain.RightsRestricted, nil
	foreign.URL, ours.URL = "https://example.org/x.jpg", base+"research/images/ours.webp"
	images = append(images, closed, unlicensed, foreign, ours)

	st := storage.NewFake()
	ctx := context.Background()
	storedKey := researchImageKey(images[6].URL)
	if err := st.Put(ctx, "public", storedKey, strings.NewReader("x"), 1, "image/webp"); err != nil {
		t.Fatal(err)
	}
	saved, hidden := map[string]string{}, map[string]bool{}
	var fetched []string
	healthy := false
	m := &imageMirror{
		base: base, bucket: "public", store: st, work: t.TempDir(), logger: slog.New(slog.DiscardHandler),
		editable: func(_ context.Context, im domain.Image) (bool, error) { return im.ID != "edited", nil },
		lookup: func(_ context.Context, files []string) (map[string]media.CommonsImage, error) {
			return commons, nil
		},
		lookupWiki: func(_ context.Context, files []string) (map[string]media.CommonsImage, error) {
			if !reflect.DeepEqual(files, []string{"missing.jpg", "azwiki.jpg"}) {
				t.Errorf("az.wikipedia asked for %v", files)
			}
			return map[string]media.CommonsImage{"azwiki.jpg": {URL: "https://upload.wikimedia.org/wikipedia/az/azwiki", MIME: "image/jpeg", License: "pd"}}, nil
		},
		fetch: func(_ context.Context, url, path string) error {
			fetched = append(fetched, url)
			switch {
			case strings.HasSuffix(url, "/broken") && !healthy:
				return errors.New("HTTP 404")
			case strings.HasSuffix(url, "/notimage") && !healthy:
				return os.WriteFile(path, []byte("<svg xmlns='http://www.w3.org/2000/svg'/>"), 0o600)
			}
			f, err := os.Create(path)
			if err != nil {
				return err
			}
			defer func() { _ = f.Close() }()
			return png.Encode(f, image.NewRGBA(image.Rect(0, 0, 64, 48)))
		},
		save: func(_ context.Context, im domain.Image) error {
			if im.ID == "nosave" && !healthy {
				return errors.New("database says no")
			}
			if hidden[im.ID] = im.Workflow == domain.WfArchived; hidden[im.ID] {
				return nil
			}
			saved[im.ID] = im.URL
			return nil
		},
	}
	rep := m.run(ctx, images)
	want := mirrorReport{Mirrored: 3, Already: 2, Failed: 4, Skipped: map[string]int{
		skipMissing: 1, skipNotFree: 1, skipEditor: 1, skipNoRender: 1, skipNotOpen: 2, skipNotCommons: 1}}
	if !reflect.DeepEqual(rep, want) {
		t.Fatalf("report %+v, want %+v", rep, want)
	}
	if got := rep.reasons(); got != "address_not_wikimedia=1, changed_by_editor=1, not_found=1, not_free=1, not_open_or_no_licence=2, svg_without_png=1" {
		t.Errorf("reasons %q", got)
	}
	if len(saved) != 4 || saved["azwiki"] == "" || saved["good"] != base+researchImageKey(images[7].URL) || saved["stored"] != base+storedKey || saved["flag"] == "" {
		t.Errorf("saved %v", saved)
	}
	if !hidden["fairuse"] || !hidden["missing"] || !hidden["plain"] || hidden["good"] || hidden["broken"] {
		t.Errorf("hidden %v", hidden)
	}
	for _, u := range fetched {
		if strings.HasSuffix(u, ".svg") || !commonsHost(u) {
			t.Errorf("downloaded %s", u)
		}
	}
	body, info, err := st.Get(ctx, "public", researchImageKey(images[7].URL), "")
	if err != nil || info.ContentType != "image/webp" {
		t.Fatalf("stored picture: %+v %v", info, err)
	}
	head := make([]byte, 12)
	_, _ = io.ReadFull(body, head)
	_ = body.Close()
	if string(head[8:]) != "WEBP" {
		t.Errorf("not WebP: %q", head)
	}

	// The cause is gone: only the failed ones are done again.
	healthy, fetched = true, nil
	for i := range images {
		if u, ok := saved[images[i].ID]; ok {
			images[i].URL = u
		}
		if hidden[images[i].ID] {
			images[i].Workflow = domain.WfArchived
		}
	}
	// The licence of "fairuse" was corrected: it is shown again.
	commons["fairuse.jpg"] = thumb("fairuse")
	m.lookupWiki = func(context.Context, []string) (map[string]media.CommonsImage, error) { return nil, nil }
	rep = m.run(ctx, images)
	if hidden["fairuse"] || saved["fairuse"] == "" || !hidden["missing"] {
		t.Errorf("second run: hidden %v", hidden)
	}
	// "nosave" was copied before; now only its address is saved.
	if rep.Mirrored != 3 || rep.Already != 6 || rep.Failed != 1 || len(fetched) != 3 {
		t.Fatalf("second run %+v, fetched %v", rep, fetched)
	}
}

// A failed API request fails its pictures, not the run.
func TestImageMirrorLookupFails(t *testing.T) {
	m := &imageMirror{
		base: "https://media.example/", bucket: "public", store: storage.NewFake(), logger: slog.New(slog.DiscardHandler),
		editable: func(context.Context, domain.Image) (bool, error) { return true, nil },
		lookup: func(context.Context, []string) (map[string]media.CommonsImage, error) {
			return nil, errors.New("commons: HTTP 503")
		},
	}
	if rep := m.run(context.Background(), []domain.Image{researchImage("a"), researchImage("b")}); rep.Failed != 2 {
		t.Fatalf("report %+v", rep)
	}
}
