package cms

import (
	"slices"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

func TestFindLinks(t *testing.T) {
	people := []LineageAshiq{{ID: "me", Name: "Aşıq Nümunə"}, {ID: "ali", Name: "Aşıq Alı"}, {ID: "necef", Name: "Aşıq Nəcəf"}, {ID: "esed", Name: "Aşıq Əsəd"}, {ID: "alidede", Name: "Aşıq Alı Dədə"}}
	for bio, want := range map[string][]string{
		"O, Aşıq Alının şəyirdi olmuşdur.":                       {"teacher_of ali me"},
		"Sənəti Aşıq Alının yanında öyrənib, onun şəyirdi olub.": nil, // «onun»: whose, a person must read
		"Aşıq Nəcəfin ilk ustadı idi.":                           {"teacher_of me necef"},
		"Ustadı Aşıq Alı olub.":                                  {"teacher_of ali me"},
		"Şəyirdləri: Aşıq Nəcəf, Aşıq Əsəd və başqaları.":        {"teacher_of me necef", "teacher_of me esed"},
		"Aşıq Əsədin oğludur.":                                   {"family_of esed me"},
		"Atası Aşıq Əsəd də aşıq idi.":                           {"family_of esed me"},
		"Aşıq Alı Dədənin şagirdidir.":                           {"teacher_of alidede me"},
		"Aşıq Alı ilə deyişib. Şəyirdləri çox olub.":             nil,
		"Aşıq Nümunənin şəyirdi.":                                nil, // oneself
	} {
		var got []string
		for _, s := range FindLinks(LineageAshiq{ID: "me", Name: "Aşıq Nümunə", Bio: bio}, people) {
			got = append(got, string(s.Type)+" "+s.From+" "+s.To)
			if s.Snippet == "" {
				t.Errorf("%q: no sentence", bio)
			}
		}
		slices.Sort(got)
		slices.Sort(want)
		if !slices.Equal(got, want) {
			t.Errorf("%q: %v, want %v", bio, got, want)
		}
	}
}

func TestCheckLineage(t *testing.T) {
	year := func(y int) *int { return &y }
	src := "s"
	people := []LineageAshiq{
		{ID: "a", BirthYear: year(1800), Workflow: domain.WfPublished}, {ID: "b", BirthYear: year(1790), Workflow: domain.WfPublished},
		{ID: "c", Workflow: domain.WfPublished}, {ID: "d", Workflow: domain.WfDraft}, {ID: "e", Workflow: domain.WfPublished},
	}
	link := func(typ domain.RelationType, from, to string, source *string, state string) LineageLink {
		return LineageLink{ID: from + to, Type: typ, From: from, To: to, SourceID: source, State: state}
	}
	const T, P = domain.RelTeacherOf, domain.RelPeerOf
	for name, tc := range map[string]struct {
		links []LineageLink
		want  []string // without «alone»
	}{
		"clean":           {[]LineageLink{link(T, "a", "c", &src, LinkNew)}, nil},
		"cycle":           {[]LineageLink{link(T, "a", "c", &src, LinkLive), link(T, "c", "e", &src, LinkLive), link(T, "e", "a", &src, LinkNew)}, []string{"!cycle"}},
		"cut by removing": {[]LineageLink{link(T, "a", "c", &src, LinkLive), link(T, "c", "a", &src, LinkRemoved)}, nil},
		"older":           {[]LineageLink{link(T, "a", "b", &src, LinkNew)}, []string{"older"}},
		"twice":           {[]LineageLink{link(P, "a", "c", &src, LinkLive), link(P, "c", "a", &src, LinkNew)}, []string{"!twice"}},
		"no source, new":  {[]LineageLink{link(T, "a", "c", nil, LinkNew)}, []string{"!nosource"}},
		"no source, live": {[]LineageLink{link(T, "a", "c", nil, LinkLive)}, []string{"nosource"}},
		"not published":   {[]LineageLink{link(T, "a", "d", &src, LinkNew)}, []string{"hidden"}},
	} {
		var got []string
		alone := 0
		for _, w := range CheckLineage(people, tc.links) {
			if w.Kind == "alone" {
				alone++
				continue
			}
			k := w.Kind
			if w.Bad {
				k = "!" + k
			}
			got = append(got, k)
		}
		if !slices.Equal(got, tc.want) {
			t.Errorf("%s: %v, want %v", name, got, tc.want)
		}
		if name == "clean" && alone != 3 {
			t.Errorf("%d without a link, want 3", alone)
		}
	}
}
