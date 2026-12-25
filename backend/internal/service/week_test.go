package service

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

func TestWeekBeginsOnMondayInBaku(t *testing.T) {
	for at, want := range map[string]string{
		"2026-12-27T19:59:59Z": "2026-12-21", // Sunday 23:59:59 in Baku
		"2026-12-27T20:00:00Z": "2026-12-28", // Monday 00:00
		"2027-01-01T12:00:00Z": "2026-12-28",
	} {
		now, _ := time.Parse(time.RFC3339, at)
		if got := domain.WeekOf(now); got != want {
			t.Errorf("%s: %s, want %s", at, got, want)
		}
	}
}

// rotation is a catalog of n ashiqs with a photo and a biography, and of two
// that lack one of them.
func rotation(t *testing.T, n int, more func(*store.Dataset)) (c *Catalog, at func(week int)) {
	c = fixture(t, func(d *store.Dataset) {
		d.Ashiqs = nil
		add := func(id, bio string, photo bool) {
			a := domain.Ashiq{ID: id, Slug: id, DisplayName: "Aşıq " + id, Name: id, SortKey: id, Bio: &bio}
			a.Workflow, a.Rights, a.SourceStatus = domain.WfPublished, domain.RightsOpen, domain.SrcConfirmed
			if photo {
				a.Image = &domain.ItemImage{MediaID: "foto"}
			}
			d.Ashiqs = append(d.Ashiqs, a)
		}
		for i := range n {
			add(fmt.Sprintf("a%d", i), "Birinci cümlə. İkinci cümlə.", true)
		}
		add("a-fotosuz", "Bioqrafiya.", false)
		add("a-biosuz", " ", true)
		m := domain.MediaAsset{ID: "foto", Slug: "foto", Title: "Foto"}
		m.Workflow, m.Rights, m.SourceStatus = domain.WfPublished, domain.RightsOpen, domain.SrcConfirmed
		d.Media = append(d.Media, m)
		if more != nil {
			more(d)
		}
	})
	c.WithMediaFiles(func(_ context.Context, items []domain.MediaAsset) (map[string]*domain.MediaFiles, error) {
		out := map[string]*domain.MediaFiles{}
		for _, m := range items {
			switch {
			case m.ID == "foto":
				out[m.ID] = &domain.MediaFiles{Images: []domain.ImageSrc{{URL: "/f.webp", Width: 480}}}
			case strings.HasPrefix(m.ID, "ses"):
				out[m.ID] = &domain.MediaFiles{Audio: &domain.AudioFile{URL: "/s.m4a"}}
			}
		}
		return out, nil
	})
	return c, func(week int) {
		c.now = func() time.Time { return time.Date(2026, 12, 21, 9, 0, 0, 0, time.UTC).AddDate(0, 0, 7*week) }
	}
}

func shown(t *testing.T, c *Catalog) string {
	t.Helper()
	w := must[Home](t)(c.Home(ctx)).AshiqOfWeek
	if w == nil {
		return ""
	}
	return w.Ashiq.ID
}

func TestAshiqOfWeekTakesTurns(t *testing.T) {
	c, at := rotation(t, 3, nil)
	var got []string
	for week := range 6 {
		at(week)
		id := shown(t, c)
		if again := shown(t, c); again != id {
			t.Errorf("week %d: %s, then %s", week, id, again)
		}
		got = append(got, id)
	}
	if want := []string{"a0", "a1", "a2", "a0", "a1", "a2"}; !slices.Equal(got, want) {
		t.Errorf("shown %v, want %v", got, want)
	}
}

func TestNoAshiqOfWeekWithoutPhotoAndBiography(t *testing.T) {
	c, at := rotation(t, 0, nil)
	at(0)
	if id := shown(t, c); id != "" {
		t.Errorf("%s is shown", id)
	}
	p := must[WeekPlan](t)(c.WeekPlan(ctx, 2))
	if p.Ready != 0 || p.Waiting != 2 || p.Weeks[0].AshiqID != "" || p.Weeks[0].Name != "" {
		t.Errorf("plan %+v", p)
	}
}

func TestNextPassesOverExcludedAndPinned(t *testing.T) {
	ready := []domain.Ashiq{{ID: "a"}, {ID: "b"}, {ID: "c"}}
	weeks := []domain.AshiqWeek{{Week: "2026-12-21", AshiqID: "a"}, {Week: "2027-01-11", AshiqID: "b", Pinned: true}}
	if id, _ := next(ready, weeks, nil, "2026-12-28"); id != "c" {
		t.Errorf("%s, want c: a was shown, b comes soon", id)
	}
	if id, _ := next(ready, weeks, []string{"c"}, "2026-12-28"); id != "a" {
		t.Errorf("%s, want a: c is excluded", id)
	}
	if _, ok := next(ready, nil, []string{"a", "b", "c"}, "2026-12-28"); ok {
		t.Error("everybody is excluded")
	}
}

func TestAshiqOfWeekPoemAndTune(t *testing.T) {
	long := strings.TrimSpace(strings.Repeat("bir\niki\nüç\ndörd\n\n", 5))
	c, at := rotation(t, 1, func(d *store.Dataset) {
		poem := func(id, text string, r domain.Rights) {
			p := domain.Poem{ID: id, Slug: id, Title: id, Text: domain.PoemText{Published: &text}}
			p.Workflow, p.Rights, p.SourceStatus = domain.WfPublished, r, domain.SrcConfirmed
			d.Poems = append(d.Poems, p)
			d.Relations = append(d.Relations, domain.Relation{ID: "r" + id, Type: domain.RelAuthorOf, From: *ref(domain.KindAshiq, "a0"), To: *ref(domain.KindPoem, id), Status: domain.SrcConfirmed})
		}
		poem("s-uzun", long, domain.RightsOpen)
		poem("s-bagli", "bağlı\nşeir", domain.RightsPortalOnly)
		for _, id := range []string{"h-sessiz", "h-sesli"} {
			h := domain.Hava{ID: id, Slug: id, Name: id}
			h.Workflow, h.Rights, h.SourceStatus = domain.WfPublished, domain.RightsOpen, domain.SrcConfirmed
			d.Havas = append(d.Havas, h)
			d.Relations = append(d.Relations, domain.Relation{ID: "r" + id, Type: domain.RelPerformed, From: *ref(domain.KindAshiq, "a0"), To: *ref(domain.KindHava, id), Status: domain.SrcConfirmed})
		}
		m := domain.MediaAsset{ID: "ses", Slug: "ses", Title: "Səs"}
		m.Workflow, m.Rights, m.SourceStatus = domain.WfPublished, domain.RightsOpen, domain.SrcConfirmed
		d.Media = append(d.Media, m)
		d.Relations = append(d.Relations, domain.Relation{ID: "rses", Type: domain.RelRecordingOf, From: *ref(domain.KindMedia, "ses"), To: *ref(domain.KindHava, "h-sesli"), Status: domain.SrcConfirmed})
	})
	for week := range 3 {
		at(week)
		w := must[Home](t)(c.Home(ctx)).AshiqOfWeek
		if w.Poem == nil || w.Poem.Slug != "s-uzun" || w.Poem.Whole || strings.Count(w.Poem.Text, "bir") != 3 {
			t.Fatalf("poem %+v", w.Poem)
		}
		if w.Hava == nil || w.Hava.Slug != "h-sesli" || w.Recording == nil || w.Recording.Files.Audio == nil {
			t.Fatalf("hava %+v, recording %+v", w.Hava, w.Recording)
		}
	}
}

func TestBeginningOfBiography(t *testing.T) {
	for in, want := range map[string]string{
		"Bir. İki! Üç? Dörd.":                               "Bir. İki! Üç?",
		"XIX. əsrdə A. Ələsgər yaşayıb.  O, aşıq idi.":      "XIX. əsrdə A. Ələsgər yaşayıb. O, aşıq idi.",
		"Nöqtəsiz mətn":                                     "Nöqtəsiz mətn",
		strings.Repeat("söz ", 200):                         strings.TrimSpace(strings.Repeat("söz ", 105)) + "…",
		"Qısa cümlə. U" + strings.Repeat("zun ", 200) + ".": "Qısa cümlə.",
	} {
		if got := beginning(in); got != want {
			t.Errorf("%.40q: %q, want %q", in, got, want)
		}
	}
}
