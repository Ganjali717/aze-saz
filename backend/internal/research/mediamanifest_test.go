package research

import (
	"context"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
)

type mediaDB struct {
	fakeDB
	videos map[string]string
	havas  map[string][]string
}

func (m mediaDB) MediaByYouTube(_ context.Context, ids []string) (map[string]string, error) {
	out := map[string]string{}
	for _, id := range ids {
		if v, ok := m.videos[id]; ok {
			out[id] = v
		}
	}
	return out, nil
}

func (m mediaDB) HavasByName(_ context.Context, names []string) (map[string][]string, error) {
	out := map[string][]string{}
	for _, n := range names {
		if h, ok := m.havas[n]; ok {
			out[n] = h
		}
	}
	return out, nil
}

type fakeOEmbed map[string]media.YouTubeMeta

func (f fakeOEmbed) Lookup(_ context.Context, id string) (media.YouTubeMeta, error) {
	if m, ok := f[id]; ok {
		return m, nil
	}
	return media.YouTubeMeta{}, media.ErrYouTubeUnavailable
}

func TestMediaManifestInRepository(t *testing.T) {
	ms, err := ReadMediaManifests(filepath.Join("..", "..", "..", "research", "media"))
	if err != nil || len(ms) == 0 {
		t.Fatalf("manifests: %v %d", err, len(ms))
	}
	for _, m := range ms {
		for i, e := range m.Items {
			if err := e.validate(); err != nil {
				t.Errorf("%s #%d: %v", m.file, i+1, err)
			}
		}
	}
}

func TestMediaDirs(t *testing.T) {
	root := filepath.Join("..", "..", "..", "research")
	pkgs, md := MediaDirs([]string{filepath.Join(root, "wiki-goyce-ashiqs", "data"), filepath.Join(root, "goyce-elmi-irs", "data")})
	if len(pkgs) != 2 || len(md) != 1 || filepath.Base(md[0]) != "media" {
		t.Fatalf("pkgs %v media %v", pkgs, md)
	}
}

func entry(mut func(*MediaEntry)) MediaEntry {
	e := MediaEntry{Kind: "video", Source: "youtube", YouTubeID: "559pKmJs27c", SourceURL: "https://www.youtube.com/watch?v=559pKmJs27c",
		Title: "Göyçə aşıqlığının ustadı", Rights: "public", License: "youtube-embed"}
	if mut != nil {
		mut(&e)
	}
	return e
}

func TestMediaEntryValidation(t *testing.T) {
	for name, mut := range map[string]func(*MediaEntry){
		"no license":     func(e *MediaEntry) { e.License = "" },
		"no source":      func(e *MediaEntry) { e.SourceURL = "" },
		"bad id":         func(e *MediaEntry) { e.YouTubeID = "../x" },
		"not open":       func(e *MediaEntry) { e.Rights = "portal_only" },
		"bad source":     func(e *MediaEntry) { e.Source = "tiktok" },
		"commons no url": func(e *MediaEntry) { e.Source = "commons" },
		"bad role": func(e *MediaEntry) {
			e.AshiqLinks = append(e.AshiqLinks, struct {
				ID   string `json:"id"`
				Role string `json:"role"`
			}{"ashiq-ali", "teacher"})
		},
	} {
		if err := entry(mut).validate(); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
	if err := entry(nil).validate(); err != nil {
		t.Fatal(err)
	}
}

func TestYouTubeCards(t *testing.T) {
	str := func(s string) *string { return &s }
	link := func(id, role string) struct {
		ID   string `json:"id"`
		Role string `json:"role"`
	} {
		return struct {
			ID   string `json:"id"`
			Role string `json:"role"`
		}{id, role}
	}
	m := MediaManifest{file: "youtube-goyce.json", Collector: "EM", Collected: "2026-12-22", Items: []MediaEntry{
		entry(func(e *MediaEntry) {
			e.AshiqLinks = append(e.AshiqLinks, link("ashiq-ali", "about"), link("ashiq-haci", "performed"), link("ashiq-yox", "featured"), link("fetulla", "featured"))
			e.Note = str("Части I и II дастана")
		}),
		entry(func(e *MediaEntry) {
			e.YouTubeID, e.Title, e.HavaSlug = "bwBIgT74ujA", "Göyçəgülü", str("goycegulu")
		}),
		entry(func(e *MediaEntry) { e.YouTubeID, e.Title, e.HavaName = "2kUGIPfPcZA", "Cəlili", str("Cəlili") }),
		entry(func(e *MediaEntry) { e.YouTubeID = "XOoFZ5APLGQ" }), // already stored
		entry(func(e *MediaEntry) { e.YouTubeID, e.License = "hF74abIXcZM", "" }),
		entry(func(e *MediaEntry) {
			e.Source, e.URL, e.Author = "commons", "https://upload.wikimedia.org/x.ogg", str("A")
		}),
		entry(nil), // the same video twice
	}}
	db := mediaDB{
		fakeDB: fakeDB{
			{Kind: domain.KindAshiq, ID: "ashiq-ali"}:     "ali",
			{Kind: domain.KindAshiq, ID: "ashiq-haci"}:    "haci",
			{Kind: domain.KindAshiq, ID: "ashiq-fetulla"}: "fetulla", // linked by its slug
			{Kind: domain.KindHava, ID: "hava-goycegulu"}: "goycegulu",
		},
		videos: map[string]string{"XOoFZ5APLGQ": "media-old"},
		havas:  map[string][]string{}, // «Cəlili» matches no hava: left to the editor
	}
	yt := fakeOEmbed{"559pKmJs27c": {Title: "T", Channel: "Kanal"}, "bwBIgT74ujA": {Title: "G", Channel: "K2"}}
	d, rep, err := YouTubeCards(context.Background(), time.Now(), []MediaManifest{m}, db, yt)
	if err != nil {
		t.Fatal(err)
	}
	if rep.Created != 3 || rep.Existing != 2 || rep.Refused != 1 || rep.Pending != 1 || rep.Unresolved != 2 || len(d.Media) != 3 {
		t.Fatalf("report %+v, media %d", rep, len(d.Media))
	}
	first := d.Media[0]
	if first.Workflow != domain.WfDraft || first.SourceStatus != domain.SrcChecking || first.Rights != domain.RightsOpen ||
		first.YouTube == nil || first.YouTube.ID != "559pKmJs27c" || first.YouTube.Channel != "Kanal" || first.Author == nil || *first.Author != "Kanal" ||
		*first.SourceURL != "https://www.youtube.com/watch?v=559pKmJs27c" || !strings.HasPrefix(first.ID, "media-") || first.Slug != strings.ToLower(first.Slug) {
		t.Fatalf("card %+v", first)
	}
	if n := *first.EditorNote; !strings.Contains(n, "Части I и II") || !strings.Contains(n, "ashiq-yox") || !strings.Contains(n, "research/media/youtube-goyce.json") {
		t.Fatalf("note %q", n)
	}
	// The third video: oEmbed says unavailable, no channel.
	if third := d.Media[2]; !third.YouTube.Unavailable || third.Author != nil || !strings.Contains(*third.EditorNote, "Cəlili") {
		t.Fatalf("unavailable card %+v", third)
	}
	types := map[domain.RelationType]int{}
	for _, r := range d.Relations {
		if !r.Valid() {
			t.Fatalf("invalid relation %+v", r)
		}
		types[r.Type]++
	}
	if types[domain.RelAbout] != 1 || types[domain.RelParticipant] != 2 || types[domain.RelRecordingOf] != 1 {
		t.Fatalf("relations %v", types)
	}
	// Run again with the cards stored: nothing new (idempotent by video ID).
	for _, x := range d.Media {
		db.videos[x.YouTube.ID] = x.ID
	}
	d2, rep2, _ := YouTubeCards(context.Background(), time.Now(), []MediaManifest{m}, db, yt)
	if len(d2.Media) != 0 || rep2.Existing != 5 {
		t.Fatalf("second run: %d media, %+v", len(d2.Media), rep2)
	}
}

// TestPoemIndex: 126 of the 168 entries of poems-elesger-index.json
// become title-only draft poems of Aşıq Ələsgər (EM 23.12); 42 are the two
// section headings of the menu, once per page (QA #223).
func TestPoemIndex(t *testing.T) {
	root := filepath.Join("..", "..", "..", "research")
	d, rep, err := Read(time.Now(), filepath.Join(root, "wiki-goyce-ashiqs", "data"), filepath.Join(root, "goyce-elmi-irs", "data"))
	if err != nil {
		t.Fatal(err)
	}
	if rep.Poems != 126 || len(d.Poems) != 126 || len(rep.NotPoems) != 42 {
		t.Fatalf("poems: report %d, dataset %d", rep.Poems, len(d.Poems))
	}
	authored := 0
	for _, r := range d.Relations {
		if r.Type == domain.RelAuthorOf && r.From.ID == "ashiq-elesger" {
			authored++
		}
	}
	slugs := map[string]bool{}
	for _, p := range d.Poems {
		if p.Workflow != domain.WfDraft || p.SourceStatus != domain.SrcChecking || p.Text.Published != nil || slugs[p.Slug] {
			t.Fatalf("poem %+v", p)
		}
		slugs[p.Slug] = true
		if strings.HasSuffix(p.Title, "təcnislər") {
			t.Errorf("a heading is a poem: %s", p.Title)
		}
	}
	if authored != 126 {
		t.Fatalf("author relations: %d", authored)
	}
}
