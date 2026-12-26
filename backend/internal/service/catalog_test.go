package service

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/seed"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
	"github.com/Ganjali717/aze-saz/backend/internal/store/memory"
	"github.com/Ganjali717/aze-saz/backend/internal/store/storetest"
)

var ctx = context.Background()

func seeded(t *testing.T) *Catalog {
	t.Helper()
	d, err := seed.Load()
	if err != nil {
		t.Fatal(err)
	}
	return NewCatalog(memory.New(d))
}

func fixture(t *testing.T, mutate func(*store.Dataset)) *Catalog {
	t.Helper()
	d := storetest.Fixture()
	if mutate != nil {
		mutate(&d)
	}
	return NewCatalog(memory.New(d))
}

func must[T any](t *testing.T) func(T, error) T {
	return func(v T, err error) T {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
		return v
	}
}

func TestAshiqProfileExpandsRelations(t *testing.T) {
	c := seeded(t)
	d := must[AshiqDetail](t)(c.Ashiq(ctx, "numune-asiq-2"))

	if got := placeNames(d.Places); !slices.Equal(got, []string{"Kənd B", "Göyçə"}) {
		t.Errorf("place chain = %v, want [Kənd B Göyçə] (rayon level skipped)", got)
	}
	if len(d.Teachers) != 1 || d.Teachers[0].Slug != "numune-asiq-1" || d.Teachers[0].Relation != domain.RelTeacherOf {
		t.Errorf("teachers = %+v", d.Teachers)
	}
	var students []string
	for _, s := range d.Students {
		students = append(students, s.Slug)
	}
	if !slices.Equal(students, []string{"numune-asiq-4", "numune-asiq-5"}) {
		t.Errorf("students = %v", students)
	}
	if d.Counts.Havas != 3 || d.Counts.Sources != 1 || d.Counts.Links != 3 {
		t.Errorf("counts = %+v", d.Counts)
	}

	havas := must[[]LinkedHava](t)(c.AshiqHavas(ctx, "numune-asiq-2"))
	for _, h := range havas {
		if h.Relation != domain.RelAttributed || h.RelationStatus != domain.SrcChecking {
			t.Errorf("hava %s: relation %s/%s, want attributed/checking", h.Slug, h.Relation, h.RelationStatus)
		}
	}
}

func TestAshiqHavaTypesStayDistinct(t *testing.T) {
	c := fixture(t, nil)
	card := must[HavaDetail](t)(c.Hava(ctx, "goyce-gulu"))
	got := map[string]domain.RelationType{}
	for _, a := range card.Ashiqs {
		got[a.Slug] = a.Relation
	}
	want := map[string]domain.RelationType{"asiq-veli": domain.RelAttributed, "asiq-bilal": domain.RelPerformed}
	if len(got) != len(want) || got["asiq-veli"] != want["asiq-veli"] || got["asiq-bilal"] != want["asiq-bilal"] {
		t.Fatalf("ashiqs = %v, want %v", got, want)
	}
}

func TestUnpublishedNeverLeaks(t *testing.T) {
	c := fixture(t, nil)

	if _, err := c.Ashiq(ctx, "asiq-qaralama"); !errors.Is(err, ErrNotFound) {
		t.Errorf("draft profile: err = %v, want ErrNotFound", err)
	}
	if _, err := c.Hava(ctx, "gizli-hava"); !errors.Is(err, ErrNotFound) {
		t.Errorf("approved-but-unpublished hava: err = %v, want ErrNotFound", err)
	}
	// h-ruhani is linked only to a draft ashiq: the card shows no ashiq.
	ruhani := must[HavaDetail](t)(c.Hava(ctx, "ruhani"))
	if len(ruhani.Ashiqs) != 0 {
		t.Errorf("ruhani ashiqs = %+v, want none (only a draft created it)", ruhani.Ashiqs)
	}
	list := must[List[AshiqCard]](t)(c.Ashiqs(ctx, ListParams{}))
	for _, a := range list.Items {
		if !a.Published() {
			t.Errorf("list contains unpublished %s", a.Slug)
		}
	}
	home := must[Home](t)(c.Home(ctx))
	for _, h := range home.Havas {
		if h.ID == "h-hidden" {
			t.Error("home shows an unpublished featured hava")
		}
	}
	lineage := must[Lineage](t)(c.Lineage(ctx))
	for _, e := range lineage.Edges {
		if e.From == "asiq-qaralama" || e.To == "asiq-qaralama" {
			t.Error("lineage has an edge to a draft")
		}
	}
}

func TestHomeUsesManualSelection(t *testing.T) {
	c := seeded(t)
	h := must[Home](t)(c.Home(ctx))
	if len(h.Ashiqs) != 3 || len(h.Havas) != 6 {
		t.Fatalf("home: %d ashiqs, %d havas, want 3 and 6", len(h.Ashiqs), len(h.Havas))
	}
	if h.HavaOfWeek == nil || h.HavaOfWeek.Slug != "goyce-gulu" {
		t.Fatalf("hava of the week = %+v", h.HavaOfWeek)
	}
	if h.Counts["ashiqs"] != 9 || h.Counts["instruments"] != 5 {
		t.Errorf("counts = %v", h.Counts)
	}
}

// A publication names the ashiqs it is about, the published ones only.
func TestPublicationAshiqs(t *testing.T) {
	c := fixture(t, func(d *store.Dataset) {
		p := domain.Publication{ID: "p-about", Slug: "p-about", Title: "Kitab", SortKey: "k"}
		p.Workflow, p.Rights, p.SourceStatus = domain.WfPublished, domain.RightsOpen, domain.SrcConfirmed
		d.Publications = append(d.Publications, p)
		for i, a := range d.Ashiqs {
			d.Relations = append(d.Relations, domain.Relation{ID: "about-" + a.ID, Type: domain.RelAbout, Status: domain.SrcConfirmed,
				From: domain.Ref{Kind: domain.KindPublication, ID: "p-about"}, To: domain.Ref{Kind: domain.KindAshiq, ID: d.Ashiqs[i].ID}})
		}
	})
	got := must[PublicationDetail](t)(c.Publication(ctx, "p-about"))
	if len(got.Ashiqs) == 0 || len(got.Ashiqs) >= len(got.About) {
		t.Fatalf("%d ashiqs of %d", len(got.Ashiqs), len(got.About))
	}
	for _, a := range got.Ashiqs {
		if a.Slug == "asiq-qaralama" || a.DisplayName == "" {
			t.Errorf("ashiq %+v", a)
		}
	}
}

// «Günün misrası»: the first two lines of open, published poems, the same
// all day and another poem first tomorrow.
func TestVerses(t *testing.T) {
	poem := func(id, text string, wf domain.Workflow, r domain.Rights) domain.Poem {
		p := domain.Poem{ID: id, Slug: id, Title: id, SortKey: id, Text: domain.PoemText{Original: &text}}
		p.Workflow, p.Rights, p.SourceStatus = wf, r, domain.SrcConfirmed
		return p
	}
	c := fixture(t, func(d *store.Dataset) {
		d.Poems = append(d.Poems,
			poem("v-1", "Birinci misra,\n\n  İkinci misra.\nÜçüncü", domain.WfPublished, domain.RightsOpen),
			poem("v-2", "Dağlar\nDurnalar", domain.WfPublished, domain.RightsOpen),
			poem("v-draft", "Qaralama\nmisra", domain.WfDraft, domain.RightsOpen),
			poem("v-closed", "Bağlı\nmisra", domain.WfPublished, domain.RightsRestricted),
			poem("v-one", "Tək misra", domain.WfPublished, domain.RightsOpen),
			poem("v-prose", strings.Repeat("uzun nəsr ", 20)+"\nsonra", domain.WfPublished, domain.RightsOpen))
	})
	first := map[string]bool{}
	for _, day := range []string{"2027-01-01", "2027-01-02"} {
		now, _ := time.Parse("2006-01-02", day)
		c.now = func() time.Time { return now }
		got := map[string][]string{}
		vs := must[Home](t)(c.Home(ctx)).Verses
		for _, v := range vs {
			got[v.Slug] = v.Lines
		}
		if !slices.Equal(got["v-1"], []string{"Birinci misra,", "İkinci misra."}) || got["v-2"] == nil {
			t.Fatalf("verses %v", got)
		}
		for _, no := range []string{"v-draft", "v-closed", "v-one", "v-prose"} {
			if got[no] != nil {
				t.Errorf("%s is shown", no)
			}
		}
		first[vs[0].Slug] = true
	}
	if len(first) != 2 {
		t.Error("the same poem first on both days")
	}
}

func TestHavaOfWeekWindow(t *testing.T) {
	from, to := "2027-01-01", "2027-01-07"
	c := fixture(t, func(d *store.Dataset) {
		d.Featured.HavaOfWeek = &domain.HavaOfWeek{HavaID: "h-goyce", From: &from, To: &to}
	})
	for day, want := range map[string]bool{"2026-12-31": false, "2027-01-01": true, "2027-01-07": true, "2027-01-08": false} {
		now, _ := time.Parse("2006-01-02", day)
		c.now = func() time.Time { return now }
		h := must[Home](t)(c.Home(ctx))
		if got := h.HavaOfWeek != nil; got != want {
			t.Errorf("%s: shown = %v, want %v", day, got, want)
		}
	}
}

func TestAlphabetPanelAndSort(t *testing.T) {
	c := fixture(t, nil)
	list := must[List[AshiqCard]](t)(c.Ashiqs(ctx, ListParams{}))
	var names, letters []string
	for _, a := range list.Items {
		names = append(names, a.Name)
	}
	for _, f := range list.Facets["letter"] {
		letters = append(letters, f.Value)
	}
	if !slices.Equal(names, []string{"Alı", "Bilal", "Ələsgər", "Vəli"}) {
		t.Errorf("order = %v", names)
	}
	slices.Sort(letters)
	if !slices.Equal(letters, []string{"A", "B", "V", "Ə"}) {
		t.Errorf("letters = %v", letters)
	}
}

func TestPlaceChainSkipsMissingLevel(t *testing.T) {
	c := seeded(t)
	p := must[PlaceDetail](t)(c.Place(ctx, "kend-a"))
	if got := placeNames(p.Chain); !slices.Equal(got, []string{"Kənd A", "Göyçə"}) {
		t.Errorf("chain = %v", got)
	}
	g := must[PlaceDetail](t)(c.Place(ctx, "goyce"))
	if len(g.Children) != 6 || len(g.Ashiqs) != 9 || g.IsSample {
		t.Errorf("goyce: %d children, %d ashiqs, isSample %v", len(g.Children), len(g.Ashiqs), g.IsSample)
	}
}

func TestSearch(t *testing.T) {
	c := seeded(t)
	tests := []struct {
		name, q, cat string
		wantGroup    SearchCategory
		wantMin      int
		wantFirst    string
	}{
		{"folded genre", "qosma", "sheir", CatSheir, 2, "Qoşma — nümunə mətn 1"},
		{"hava by alt name", "goycegulu", "hava", CatHava, 1, "Göyçə gülü"},
		{"exact match first", "göyçə", "yer", CatYer, 1, "Göyçə"},
		{"kitab covers monographs", "tedqiqatlar", "kitab", CatKitab, 1, "Göyçə aşıq məktəbi: tədqiqatlar (kataloq nümunəsi)"},
		{"meqale covers conference papers", "meruze", "meqale", CatMeqale, 1, "Aşıq irsinin rəqəmsallaşdırılması (məruzə nümunəsi)"},
		{"muhit is Göyçə pages", "meclis", "muhit", CatMuhit, 1, "Aşıq məclisləri"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			r := must[SearchResult](t)(c.Search(ctx, tt.q, tt.cat, 10))
			if len(r.Groups) != 1 || r.Groups[0].Category != tt.wantGroup {
				t.Fatalf("groups = %+v", r.Groups)
			}
			g := r.Groups[0]
			if g.Total < tt.wantMin || g.Items[0].Title != tt.wantFirst {
				t.Fatalf("total %d, first %q", g.Total, g.Items[0].Title)
			}
		})
	}

	t.Run("articles are not books", func(t *testing.T) {
		r := must[SearchResult](t)(c.Search(ctx, "meruze", "kitab", 10))
		if r.Total != 0 {
			t.Fatalf("kitab found a conference paper: %+v", r.Groups)
		}
	})
	t.Run("all includes media and lessons", func(t *testing.T) {
		r := must[SearchResult](t)(c.Search(ctx, "numune", "", 3))
		var cats []SearchCategory
		for _, g := range r.Groups {
			cats = append(cats, g.Category)
			if len(g.Items) > 3 {
				t.Errorf("%s: %d items, limit 3", g.Category, len(g.Items))
			}
		}
		if len(cats) != 9 || !slices.Contains(cats, CatMedia) || !slices.Contains(cats, CatDers) {
			t.Errorf("categories = %v", cats)
		}
	})
	t.Run("too short", func(t *testing.T) {
		if _, err := c.Search(ctx, " ə ", "", 5); !errors.Is(err, ErrBadQuery) {
			t.Fatalf("err = %v", err)
		}
	})
	t.Run("media is all-only", func(t *testing.T) {
		if ValidSearchCategory("media") || ValidSearchCategory("ders") || !ValidSearchCategory("yer") {
			t.Fatal("category validation")
		}
	})
}

func TestMetaTaxonomiesEndWithDiger(t *testing.T) {
	m := must[Meta](t)(seeded(t).Meta(ctx))
	for _, k := range domain.TaxonomyKinds {
		terms := m.Taxonomies[k]
		if len(terms) < 2 || !terms[len(terms)-1].IsOther || terms[len(terms)-1].Label.AZ != "Digər" {
			t.Errorf("%s: last term is not Digər: %+v", k, terms)
		}
	}
	if len(m.Alphabet) != 32 || len(m.Periods) == 0 {
		t.Errorf("alphabet %d, periods %v", len(m.Alphabet), m.Periods)
	}
}

func placeNames(refs []PlaceRef) []string {
	var out []string
	for _, r := range refs {
		out = append(out, r.Name)
	}
	return out
}

// TestEveryPublicationHasASearchCategory: each publication type, "Digər"
// included, lands in exactly one of kitab and məqalə (DECISIONS, M1 acceptance).
func TestEveryPublicationHasASearchCategory(t *testing.T) {
	c := seeded(t)
	terms, err := c.s.Taxonomies(ctx, domain.TaxPubType)
	if err != nil {
		t.Fatal(err)
	}
	for _, term := range terms {
		if term.IsOther && isMeqale(term.Slug) {
			t.Errorf("Digər must be kitab")
		}
	}
	counted := map[string]int{}
	for _, cat := range []string{"kitab", "meqale"} {
		r := must[SearchResult](t)(c.Search(ctx, "numune", cat, 50))
		for _, h := range r.Groups[0].Items {
			counted[h.Slug]++
		}
	}
	all := must[List[domain.Publication]](t)(c.Publications(ctx, ListParams{Q: "numune"}))
	for _, p := range all.Items {
		if counted[p.Slug] != 1 {
			t.Errorf("%s (%s) is in %d categories, want 1", p.Slug, p.Type, counted[p.Slug])
		}
	}
}

func TestDigerPublicationIsKitab(t *testing.T) {
	c := fixture(t, func(d *store.Dataset) {
		d.Publications = append(d.Publications, domain.Publication{
			Editorial: domain.Editorial{Workflow: domain.WfPublished, SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, SourceIDs: []string{"src-1"}},
			ID:        "p-other", Slug: "diger-qeyd", Title: "Digər qeyd", SortKey: "x", Type: "diger", Authors: []string{},
		})
	})
	if r := must[SearchResult](t)(c.Search(ctx, "diger qeyd", "kitab", 10)); r.Total != 1 {
		t.Fatalf("kitab: %d hits, want the Digər publication", r.Total)
	}
	if r := must[SearchResult](t)(c.Search(ctx, "diger qeyd", "meqale", 10)); r.Total != 0 {
		t.Fatalf("məqalə: %d hits, want 0", r.Total)
	}
}

// A link carries its source only when the source is public, and only a
// confirmed link with one counts as proven.
func TestLineageSources(t *testing.T) {
	link := func(status domain.SourceStatus, source *string, workflow domain.Workflow) LineageEdge {
		c := fixture(t, func(d *store.Dataset) {
			d.Sources[0].Workflow = workflow
			d.Relations[0].Status, d.Relations[0].SourceID = status, source
		})
		l := must[Lineage](t)(c.Lineage(ctx))
		if len(l.Edges) != 1 {
			t.Fatalf("%d edges", len(l.Edges))
		}
		return l.Edges[0]
	}
	src := "src-1"
	if e := link(domain.SrcConfirmed, &src, domain.WfPublished); e.Source == nil || e.Source.Title != "Mənbə" || !e.Proven() {
		t.Errorf("sourced: %+v", e)
	}
	if e := link(domain.SrcConfirmed, &src, domain.WfDraft); e.Source != nil || e.Proven() {
		t.Errorf("a draft source got out: %+v", e.Source)
	}
	if e := link(domain.SrcConfirmed, nil, domain.WfPublished); e.Proven() {
		t.Error("proven without a source")
	}
	if e := link(domain.SrcOral, &src, domain.WfPublished); e.Source == nil || e.Proven() {
		t.Errorf("oral: %+v", e)
	}
}

// QA #222: a tie of a tune to an ashiq is shown with its source; without
// one it is on neither page, and not a filter.
func TestTuneTiesNeedASource(t *testing.T) {
	c := fixture(t, nil)
	h := must[HavaDetail](t)(c.Hava(ctx, "goyce-gulu"))
	for _, a := range h.Ashiqs {
		if a.Source == nil || a.Source.Title != "Mənbə" {
			t.Errorf("%s: no source shown", a.Slug)
		}
	}
	if src := must[[]domain.Source](t)(c.HavaSources(ctx, "goyce-gulu")); len(src) != 1 || h.Counts.Sources != 1 {
		t.Errorf("sources %+v, counted %d", src, h.Counts.Sources)
	}
	bare := fixture(t, func(d *store.Dataset) {
		for i := range d.Relations {
			if d.Relations[i].Type == domain.RelPerformed {
				d.Relations[i].SourceID = nil
			}
		}
	})
	if h = must[HavaDetail](t)(bare.Hava(ctx, "goyce-gulu")); len(h.Ashiqs) != 1 || h.Ashiqs[0].Slug != "asiq-veli" {
		t.Errorf("shown without a source: %+v", h.Ashiqs)
	}
	if hs := must[[]LinkedHava](t)(bare.AshiqHavas(ctx, "asiq-bilal")); len(hs) != 0 {
		t.Errorf("on the page of the ashiq: %+v", hs)
	}
	if l := must[List[HavaCard]](t)(bare.Havas(ctx, ListParams{Filters: map[string]string{store.FieldPerformer: "asiq-bilal"}})); l.Total != 0 {
		t.Errorf("the filter still finds %d", l.Total)
	}
}
