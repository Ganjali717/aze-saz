package research

import (
	"path/filepath"
	"strings"
	"testing"
	"time"
)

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
