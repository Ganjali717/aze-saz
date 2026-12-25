package research

import (
	"encoding/json"
	"fmt"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

var packages = []string{"../../../research/wiki-goyce-ashiqs/data", "../../../research/goyce-elmi-irs/data"}

var at = time.Date(2026, 12, 21, 12, 0, 0, 0, time.UTC)

func read(t *testing.T) (store.Dataset, Report) {
	t.Helper()
	d, rep, err := Read(at, packages...)
	if err != nil {
		t.Fatal(err)
	}
	return d, rep
}

func editorials(d store.Dataset) map[string]domain.Editorial {
	out := map[string]domain.Editorial{}
	for _, x := range d.Ashiqs {
		out["ashiq/"+x.ID] = x.Editorial
	}
	for _, x := range d.Places {
		out["place/"+x.ID] = x.Editorial
	}
	for _, x := range d.Havas {
		out["hava/"+x.ID] = x.Editorial
	}
	for _, x := range d.Publications {
		out["publication/"+x.ID] = x.Editorial
	}
	for _, x := range d.Images {
		out["image/"+x.ID] = x.Editorial
	}
	for _, x := range d.Pages {
		out["page/"+x.ID] = x.Editorial
	}
	for _, x := range d.Sources {
		out["source/"+x.ID] = x.Editorial
	}
	return out
}

func TestEverythingIsADraft(t *testing.T) {
	d, _ := read(t)
	for key, e := range editorials(d) {
		if e.Workflow != domain.WfDraft || e.IsSample || !e.UpdatedAt.Equal(at) {
			t.Errorf("%s: workflow=%s sample=%v updated=%v", key, e.Workflow, e.IsSample, e.UpdatedAt)
		}
	}
}

func TestResearchGoesToEditorNoteOnly(t *testing.T) {
	d, _ := read(t)
	for _, a := range d.Ashiqs {
		if a.EditorNote == nil {
			t.Fatalf("%s: no editor note", a.ID)
		}
		var n map[string]any
		if err := json.Unmarshal([]byte(*a.EditorNote), &n); err != nil {
			t.Fatalf("%s: editor note is not JSON: %v", a.ID, err)
		}
		if n["package"] != "wiki-goyce-ashiqs" || n["_research"] == nil {
			t.Errorf("%s: editor note = %v", a.ID, n)
		}
		pub, err := json.Marshal(a)
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(string(pub), "wikipedia") || strings.Contains(string(pub), "editorFlag") {
			t.Errorf("%s: public JSON carries research data: %s", a.ID, pub)
		}
	}
}

func TestCandidatesAndDuplicatesAreNotRecords(t *testing.T) {
	d, rep := read(t)
	// 23 duplicates marked by the researchers + 113 unmarked exact ones
	// (same title, authors and year; audit A-005).
	if rep.SkippedCandidates != 30 || rep.SkippedDuplicates != 136 || rep.SameAsDuplicates != 113 {
		t.Errorf("candidates %d, duplicates %d (same-as %d)", rep.SkippedCandidates, rep.SkippedDuplicates, rep.SameAsDuplicates)
	}
	for _, a := range d.Ashiqs {
		if strings.Contains(a.DisplayName, "Nəzərov") {
			t.Errorf("candidate imported: %s", a.DisplayName)
		}
	}
	const dup, of = "pub-sima-azadqizi-goyceli-qurbetde-parlayan-qigilcim-2020", "pub-file-name-sima-azadqizi-goyceli-qurbetde-parlayan-qigilcim-2020"
	folded := false
	for _, p := range d.Publications {
		if p.ID == dup {
			t.Errorf("duplicate %s imported", dup)
		}
		if p.ID == of {
			folded = p.EditorNote != nil && strings.Contains(*p.EditorNote, "possibleDuplicates")
		}
	}
	if !folded {
		t.Errorf("duplicate not folded into %s", of)
	}
}

func TestRelationsAreValidAndHavaRelationsStaySeparate(t *testing.T) {
	d, rep := read(t)
	types := map[domain.RelationType]int{}
	for _, r := range d.Relations {
		if !r.Valid() {
			t.Errorf("invalid relation %+v", r)
		}
		types[r.Type]++
	}
	for _, typ := range []domain.RelationType{domain.RelCreated, domain.RelPerformed, domain.RelAttributed, domain.RelTeacherOf, domain.RelFamilyOf, domain.RelAbout, domain.RelLocatedIn} {
		if types[typ] == 0 {
			t.Errorf("no %s relations", typ)
		}
	}
	if rep.CandidateRelations != 34 {
		t.Errorf("relations to candidates = %d, want 34 (2 havas + 32 lineage, kept in editor notes)", rep.CandidateRelations)
	}
	for _, a := range d.Ashiqs {
		if a.ID == "ashiq-veli" && (a.EditorNote == nil || !strings.Contains(*a.EditorNote, "Aşıq Qulu")) {
			t.Error("lineage relation to a candidate not in the note of ashiq-veli")
		}
	}
	for _, h := range d.Havas {
		if h.Region == nil || *h.Region != Goyce {
			t.Errorf("%s: region %v", h.ID, h.Region)
		}
		if h.Slug == "elesgeri" && (h.EditorNote == nil || !strings.Contains(*h.EditorNote, "Haqverdi")) {
			t.Errorf("candidate relation of %s not in its note", h.ID)
		}
	}
}

func TestPlacesHierarchy(t *testing.T) {
	d, _ := read(t)
	levels := map[domain.PlaceLevel]int{}
	ids := map[string]bool{}
	for _, p := range d.Places {
		levels[p.Level]++
		ids[p.ID] = true
	}
	if levels[domain.LevelMahal] != 1 || levels[domain.LevelRayon] != 5 || levels[domain.LevelKend] != 126 {
		t.Fatalf("levels = %v, want 1 mahal, 5 rayon, 126 kənd", levels)
	}
	withCoords := 0
	for _, p := range d.Places {
		if p.ParentID != nil && !ids[*p.ParentID] {
			t.Errorf("%s: parent %s missing", p.ID, *p.ParentID)
		}
		if p.Lat != nil {
			withCoords++
		}
	}
	if withCoords == 0 {
		t.Error("no coordinates imported")
	}
	for _, a := range d.Ashiqs {
		if a.PlaceID != nil && !ids[*a.PlaceID] {
			t.Errorf("%s: place %s missing", a.ID, *a.PlaceID)
		}
	}
}

func TestPublications(t *testing.T) {
	d, rep := read(t)
	if rep.UnknownPubTypes != 28 {
		t.Errorf("pub types mapped to diger = %d, want 28 (veb)", rep.UnknownPubTypes)
	}
	slugs := map[string]bool{}
	for _, p := range d.Publications {
		if !slices.Contains(pubTypes, p.Type) || p.Rights != domain.RightsBiblioOnly {
			t.Errorf("%s: type %q rights %s", p.ID, p.Type, p.Rights)
		}
		if slugs[p.Slug] {
			t.Errorf("duplicate slug %s", p.Slug)
		}
		slugs[p.Slug] = true
	}
}

func TestImagesAreUsableWikimediaReferences(t *testing.T) {
	d, rep := read(t)
	if rep.SkippedImages != 28 || len(d.Images) == 0 {
		t.Errorf("skipped %d, imported %d", rep.SkippedImages, len(d.Images))
	}
	for _, im := range d.Images {
		if !strings.HasPrefix(im.URL, "https://upload.wikimedia.org/wikipedia/commons/") || len(im.Licenses) == 0 {
			t.Errorf("%s: %s %v", im.ID, im.URL, im.Licenses)
		}
	}
}

func TestCommonsURL(t *testing.T) {
	// Example vector from the MediaWiki documentation.
	if got, want := CommonsURL("Example.jpg"), "https://upload.wikimedia.org/wikipedia/commons/a/a9/Example.jpg"; got != want {
		t.Errorf("CommonsURL = %s, want %s", got, want)
	}
	if got := CommonsURL("ashig Alesger.jpg"); !strings.HasSuffix(got, "/Ashig_Alesger.jpg") {
		t.Errorf("first letter and spaces: %s", got)
	}
}

func TestGoycePages(t *testing.T) {
	d, _ := read(t)
	byID := map[string]domain.Page{}
	for _, p := range d.Pages {
		byID[p.ID] = p
	}
	u, m := byID["page-goyce-umumi"], byID["page-asiq-meclisleri"]
	if len(u.Facts) != 13 || len(u.Lists) != 2 || len(u.Lists[0].Items) != 62 || len(u.Lists[1].Items) != 27 {
		t.Errorf("umumi: %d facts, lists %+v", len(u.Facts), u.Lists)
	}
	for _, f := range u.Facts {
		if len(f.Sources) == 0 {
			t.Errorf("fact without a source: %s", f.Text)
		}
	}
	if len(m.Facts) != 7 || len(m.Lists) != 1 || m.Lists[0].Key != ListSazTunings || m.Lists[0].Items[0] != "Şah pərdə kökü (Qaraçı kökü)" {
		t.Errorf("meclisler: %d facts, lists %+v", len(m.Facts), m.Lists)
	}
	if m.EditorNote == nil || !strings.Contains(*m.EditorNote, "notes") {
		t.Error("editors' note of the meclis page is not in editor_note")
	}
}

func TestReadIsDeterministic(t *testing.T) {
	a, _ := read(t)
	b, _ := read(t)
	if !reflect.DeepEqual(a, b) {
		t.Error("two reads differ")
	}
}

func TestDirWithoutPackage(t *testing.T) {
	if _, _, err := Read(at, t.TempDir()); err == nil {
		t.Error("empty dir accepted")
	}
}

// Audit A-005/A-006/A-007: the library has no publication twice (same
// title, authors and year), none without a title, and no slug with stray
// hyphens; links of folded duplicates point at the kept record.
func TestPublicationsCleanAfterImport(t *testing.T) {
	d, rep := read(t)
	seen := map[string]string{}
	for _, p := range d.Publications {
		if strings.TrimSpace(p.Title) == "" {
			t.Errorf("%s has no title", p.ID)
		}
		if strings.HasPrefix(p.Slug, "-") || strings.HasSuffix(p.Slug, "-") || strings.Contains(p.Slug, "--") {
			t.Errorf("%s: slug %q", p.ID, p.Slug)
		}
		if len(p.Authors) == 0 && p.Year == nil {
			continue
		}
		key := search.Fold(strings.Join(strings.Fields(p.Title), " ")) + "|" + strings.Join(p.Authors, ";")
		if p.Year != nil {
			key += fmt.Sprintf("|%d", *p.Year)
		}
		if other, ok := seen[key]; ok {
			t.Errorf("duplicate publications %s and %s", other, p.ID)
		}
		seen[key] = p.ID
	}
	if rep.SkippedUntitled != 2 {
		t.Errorf("untitled skipped: %d", rep.SkippedUntitled)
	}
	ids := map[string]bool{}
	for _, p := range d.Publications {
		ids[p.ID] = true
	}
	for _, r := range d.Relations {
		if r.From.Kind == domain.KindPublication && !ids[r.From.ID] {
			t.Errorf("relation %s from a folded publication %s", r.ID, r.From.ID)
		}
	}
}

func TestSplitTitle(t *testing.T) {
	for raw, want := range map[string][2]string{
		"Miskin Abdal": {"Miskin Abdal", ""},
		"Song About Stalin — https://www.amazon.com/x/dp/B0":                  {"Song About Stalin", "https://www.amazon.com/x/dp/B0"},
		"Aşıq Alı. Əsərləri. ([http://gen.az/aa.pdf]) Bakı: \"OL\" MMC, 2013": {"Aşıq Alı. Əsərləri. Bakı: \"OL\" MMC, 2013", "http://gen.az/aa.pdf"},
		"[http://musigi-dunya.az/new/added.asp?action=print&txt=144 ]":        {"musigi-dunya.az", "http://musigi-dunya.az/new/added.asp?action=print&txt=144"},
		"http://az.wikisource.org/wiki/Aşıq_İslam_Yarpızlının_həyatı":         {"Aşıq İslam Yarpızlının həyatı", "http://az.wikisource.org/wiki/Aşıq_İslam_Yarpızlının_həyatı"},
	} {
		if title, link := splitTitle(raw); title != want[0] || link != want[1] {
			t.Errorf("%q: %q %q", raw, title, link)
		}
	}
}

// QA #232 and #233, on the real packages.
func TestNoMachineTextFromTheWiki(t *testing.T) {
	root := filepath.Join("..", "..", "..", "research")
	d, _, err := Read(time.Now(), filepath.Join(root, "wiki-goyce-ashiqs", "data"), filepath.Join(root, "goyce-elmi-irs", "data"))
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range d.Publications {
		if strings.Contains(p.Title, "://") || p.Title == "" {
			t.Errorf("publication %q", p.Title)
		}
	}
	for _, s := range d.Sources {
		if strings.Contains(s.Title, "://") || s.Title == "" {
			t.Errorf("source %q", s.Title)
		}
	}
	for _, im := range d.Images {
		for _, v := range []*string{im.Author, im.Taken} {
			if v != nil && (strings.Contains(*v, "QS:") || strings.Contains(*v, "mw-parser") || strings.Contains(*v, "Unknown")) {
				t.Errorf("%s: %q", im.File, *v)
			}
		}
	}
}
