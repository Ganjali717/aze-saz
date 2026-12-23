package cms_test

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
)

type fakeYT map[string]error

func (f fakeYT) Lookup(_ context.Context, id string) (media.YouTubeMeta, error) {
	if err := f[id]; err != nil {
		return media.YouTubeMeta{}, err
	}
	return media.YouTubeMeta{Title: "Göyçə gülü", Channel: "Aşıq kanalı"}, nil
}

func ytDoc(slug string, rights domain.Rights, extra string) cms.ItemDoc {
	return cms.ItemDoc{Kind: domain.KindMedia,
		Editorial: cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: rights},
		Fields: json.RawMessage(`{"slug":"` + slug + `","title":"Video","type":"Video","kind":"video",` +
			`"author":"Aşıq X","license":"Standard YouTube License"` + extra + `}`)}
}

// EM 2026-12-22: YouTube instead of a file — ID + start only, open items
// only, oEmbed metadata, author and licence required.
func TestYouTubeMedia(t *testing.T) {
	ctx := context.Background()
	svc, _ := histEnv(t)
	svc.SetYouTube(fakeYT{"bbbbbbbbbbb": media.ErrYouTubeUnavailable})

	d, err := svc.Save(ctx, admin, ytDoc("yt-1", domain.RightsOpen, `,"youtube":"https://youtu.be/aaaaaaaaaaa?t=1m5s&si=tracking"`), true)
	if err != nil {
		t.Fatal(err)
	}
	yt, _ := field(t, d, "youtube").(map[string]any)
	if yt["id"] != "aaaaaaaaaaa" || yt["start"] != float64(65) || yt["title"] != "Göyçə gülü" || yt["channel"] != "Aşıq kanalı" || yt["url"] != nil {
		t.Fatalf("stored youtube: %v", yt)
	}
	if field(t, d, "sourceUrl") != "https://www.youtube.com/watch?v=aaaaaaaaaaa" || strings.Contains(string(d.Fields), "si=tracking") {
		t.Fatalf("raw link kept: %s", d.Fields)
	}

	for _, r := range []domain.Rights{domain.RightsPortalOnly, domain.RightsRestricted, domain.RightsBiblioOnly} {
		if _, err := svc.Save(ctx, admin, ytDoc("yt-r-"+strings.ReplaceAll(string(r), "_", "-"), r, `,"youtube":"https://youtu.be/aaaaaaaaaaa"`), true); err == nil {
			t.Errorf("YouTube accepted with rights %s", r)
		}
	}
	bad := map[string]string{
		"not youtube": `,"youtube":"https://vimeo.com/123"`,
		"unavailable": `,"youtube":"https://youtu.be/bbbbbbbbbbb"`,
		"bad id":      `,"youtube":{"id":"x"}`,
		"no licence":  `,"license":"","youtube":"https://youtu.be/aaaaaaaaaaa"`,
	}
	i := 0
	for name, extra := range bad {
		i++
		if _, err := svc.Save(ctx, admin, ytDoc("yt-b-"+string(rune('a'+i)), domain.RightsOpen, extra), true); err == nil {
			t.Errorf("%s accepted", name)
		}
	}
	img := ytDoc("yt-img", domain.RightsOpen, `,"youtube":"https://youtu.be/aaaaaaaaaaa"`)
	img.Fields = json.RawMessage(strings.Replace(string(img.Fields), `"kind":"video"`, `"kind":"image"`, 1))
	if _, err := svc.Save(ctx, admin, img, true); err == nil {
		t.Error("YouTube accepted for an image")
	}
}

// The daily check marks gone videos and lists them on the dashboard;
// a video that comes back is cleared.
func TestYouTubeDailyCheck(t *testing.T) {
	ctx := context.Background()
	svc, _ := histEnv(t)
	yt := fakeYT{}
	svc.SetYouTube(yt)
	if _, err := svc.Save(ctx, admin, ytDoc("yt-ok", domain.RightsOpen, `,"youtube":"https://youtu.be/aaaaaaaaaaa"`), true); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Save(ctx, admin, ytDoc("yt-gone", domain.RightsOpen, `,"youtube":"https://youtu.be/ccccccccccc"`), true); err != nil {
		t.Fatal(err)
	}
	yt["ccccccccccc"] = media.ErrYouTubeUnavailable
	broken, err := svc.CheckYouTube(ctx)
	if err != nil || len(broken) != 1 || broken[0].ID != "media-yt-gone" {
		t.Fatalf("broken: %+v %v", broken, err)
	}
	d, _ := svc.Get(ctx, admin, domain.KindMedia, "media-yt-gone")
	if m, _ := field(t, d, "youtube").(map[string]any); m["unavailable"] != true {
		t.Fatalf("not marked: %v", m)
	}
	delete(yt, "ccccccccccc")
	if broken, _ = svc.CheckYouTube(ctx); len(broken) != 0 {
		t.Fatalf("still broken: %+v", broken)
	}
	d, _ = svc.Get(ctx, admin, domain.KindMedia, "media-yt-gone")
	if m, _ := field(t, d, "youtube").(map[string]any); m["unavailable"] != nil {
		t.Fatalf("not cleared: %v", m)
	}
}

// One cover job when an item gets a video or another one, none on a save
// that does not change it (EM 23.12).
func TestYouTubeCoverQueue(t *testing.T) {
	ctx := context.Background()
	svc, _ := histEnv(t)
	svc.SetYouTube(fakeYT{})
	var jobs []string
	fail := false
	svc.SetPosterQueue(func(_ context.Context, mediaID, videoID string) error {
		jobs = append(jobs, mediaID+" "+videoID)
		if fail {
			return errors.New("queue is down")
		}
		return nil
	})
	step := func(name string, create bool, extra string, want ...string) {
		t.Helper()
		jobs = nil
		doc := ytDoc("cover", domain.RightsOpen, extra)
		doc.ID = "media-cover"
		if _, err := svc.Save(ctx, admin, doc, create); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if strings.Join(jobs, ",") != strings.Join(want, ",") {
			t.Errorf("%s: jobs %v, want %v", name, jobs, want)
		}
	}
	step("created", true, `,"youtube":"https://youtu.be/aaaaaaaaaaa"`, "media-cover aaaaaaaaaaa")
	step("unchanged", false, `,"youtube":{"id":"aaaaaaaaaaa"}`)
	step("only the start second", false, `,"youtube":"https://youtu.be/aaaaaaaaaaa?t=9"`)
	step("another video", false, `,"youtube":"https://youtu.be/ddddddddddd"`, "media-cover ddddddddddd")
	step("removed", false, `,"youtube":null`)
	fail = true
	step("queue down, saved anyway", false, `,"youtube":"https://youtu.be/aaaaaaaaaaa"`, "media-cover aaaaaaaaaaa")
}
