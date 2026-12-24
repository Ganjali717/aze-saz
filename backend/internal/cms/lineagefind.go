package cms

import (
	"regexp"
	"slices"
	"strings"
	"unicode"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
)

// Links between ashiqs named in their biographies. A find is only a
// suggestion with its sentence: an editor reads it and decides.

// Suggestion is a link a biography seems to speak of.
type Suggestion struct {
	Type     domain.RelationType
	From, To string // ashiq ids
	Snippet  string
}

var sentenceRe = regexp.MustCompile(`[^.!?\n]+[.!?]?`)

// Words that tell the kinship, folded, by how they start.
var (
	pupilWords   = []string{"seyird", "sagird", "yetirme"}
	masterWords  = []string{"ustad"}
	sonWords     = []string{"oglu", "ogul"}
	fatherWords  = []string{"atasi"}
	genitiveEnds = []string{"nin", "nun", "in", "un"} // folded: ı, i, u, ü
)

const nearWords = 4 // between a name in the genitive and what it owns

type word struct {
	text string // folded
	stop bool   // a comma or a bracket follows
}

func wordsOf(sentence string) []word {
	var out []word
	for _, f := range strings.Fields(sentence) {
		t := strings.TrimFunc(f, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
		if t != "" {
			out = append(out, word{search.Fold(t), strings.ContainsAny(f, ",;)")})
		}
	}
	return out
}

func starts(w string, stems []string) bool {
	return slices.ContainsFunc(stems, func(s string) bool { return strings.HasPrefix(w, s) })
}

// nameAt is where a name stands in the words: from word i up to word end.
// The last word may have an ending; owner says it is the genitive.
type nameAt struct {
	id     string
	i, end int
	owner  bool
}

func findNames(ws []word, people []LineageAshiq, self string) []nameAt {
	var out []nameAt
	for _, p := range people {
		name := strings.Fields(search.Fold(p.Name))
		if p.ID == self || len(name) == 0 || len(name[len(name)-1]) < 3 {
			continue
		}
		for i := 0; i+len(name) <= len(ws); i++ {
			ok := true
			for k, n := range name[:len(name)-1] {
				ok = ok && ws[i+k].text == n
			}
			last, bare := ws[i+len(name)-1].text, name[len(name)-1]
			if !ok || !strings.HasPrefix(last, bare) {
				continue
			}
			ending := last[len(bare):]
			if ending != "" && len(ending) > 4 {
				continue // another, longer name
			}
			out = append(out, nameAt{p.ID, i, i + len(name), slices.Contains(genitiveEnds, ending)})
		}
	}
	// «Aşıq Alı» inside «Aşıq Alı Göyçəli» is not Alı.
	return slices.DeleteFunc(out, func(a nameAt) bool {
		return slices.ContainsFunc(out, func(b nameAt) bool { return b.id != a.id && b.i <= a.i && b.end >= a.end && b.end-b.i > a.end-a.i })
	})
}

// FindLinks reads the biography of one ashiq for links to the others.
func FindLinks(me LineageAshiq, people []LineageAshiq) []Suggestion {
	var out []Suggestion
	add := func(t domain.RelationType, from, to, snippet string) {
		s := Suggestion{Type: t, From: from, To: to, Snippet: clip(strings.TrimSpace(snippet), 400)}
		if from != to && !slices.ContainsFunc(out, func(o Suggestion) bool { return o.Type == t && o.From == from && o.To == to }) {
			out = append(out, s)
		}
	}
	for _, sentence := range sentenceRe.FindAllString(me.Bio, -1) {
		ws := wordsOf(sentence)
		names := findNames(ws, people, me.ID)
		for _, n := range names {
			if n.owner { // «Aşıq Alının şəyirdi»
				for k := n.end; k < len(ws) && k < n.end+nearWords; k++ {
					switch w := ws[k].text; {
					case starts(w, pupilWords):
						add(domain.RelTeacherOf, n.id, me.ID, sentence)
					case starts(w, masterWords):
						add(domain.RelTeacherOf, me.ID, n.id, sentence)
					case starts(w, sonWords):
						add(domain.RelFamilyOf, n.id, me.ID, sentence)
					case starts(w, fatherWords):
						add(domain.RelFamilyOf, me.ID, n.id, sentence)
					default:
						if !ws[k].stop {
							continue
						}
					}
					break
				}
				continue
			}
			// «Ustadı Aşıq Alı», «Şəyirdləri: A, B və C»: the word before
			// the names, with nothing but other names in between.
			k := n.i - 1
			for k >= 0 && (inName(names, k) || ws[k].text == "ve" || ws[k].text == "olub" || ws[k].text == "olmusdur" || ws[k].text == "asiq") {
				k--
			}
			if k < 0 {
				continue
			}
			switch w := ws[k].text; {
			case strings.HasPrefix(w, "ustadi") || strings.HasPrefix(w, "ustadlari"):
				add(domain.RelTeacherOf, n.id, me.ID, sentence)
			case starts(w, pupilWords) && (strings.Contains(w, "leri") || strings.Contains(w, "lari") || strings.HasSuffix(w, "i")):
				add(domain.RelTeacherOf, me.ID, n.id, sentence)
			case starts(w, fatherWords):
				add(domain.RelFamilyOf, n.id, me.ID, sentence)
			case w == "oglu" || strings.HasPrefix(w, "ogullari"):
				add(domain.RelFamilyOf, me.ID, n.id, sentence)
			}
		}
	}
	return out
}

func inName(names []nameAt, k int) bool {
	return slices.ContainsFunc(names, func(n nameAt) bool { return k >= n.i && k < n.end })
}

func clip(s string, most int) string {
	r := []rune(s)
	if len(r) <= most {
		return s
	}
	return string(r[:most-1]) + "…"
}

// LineageWarning is something in the tree an editor should look at. Bad ones
// keep the tree from being published.
type LineageWarning struct {
	Kind   string   `json:"kind"` // cycle, older, twice, nosource, hidden, alone
	Bad    bool     `json:"bad"`
	Ashiqs []string `json:"ashiqs"` // ids, in order
	Link   string   `json:"link,omitempty"`
}

// CheckLineage looks through the links as they will be after publishing.
func CheckLineage(people []LineageAshiq, links []LineageLink) []LineageWarning {
	by := map[string]LineageAshiq{}
	for _, p := range people {
		by[p.ID] = p
	}
	out := []LineageWarning{}
	pupils := map[string][]string{}
	tied := map[string]bool{}
	seen := map[string]bool{}
	for _, l := range links {
		if l.State == LinkRemoved {
			continue
		}
		pair := []string{l.From, l.To}
		tied[l.From], tied[l.To] = true, true
		key := string(l.Type) + " " + l.From + " " + l.To
		if l.Type == domain.RelPeerOf && l.To < l.From {
			key = string(l.Type) + " " + l.To + " " + l.From
		}
		if seen[key] {
			out = append(out, LineageWarning{Kind: "twice", Bad: true, Ashiqs: pair, Link: l.ID})
		}
		seen[key] = true
		if l.SourceID == nil || *l.SourceID == "" {
			// A link that is live without a source stays until somebody edits it.
			out = append(out, LineageWarning{Kind: "nosource", Bad: l.State != LinkLive, Ashiqs: pair, Link: l.ID})
		}
		from, to := by[l.From], by[l.To]
		if l.Type != domain.RelPeerOf && from.BirthYear != nil && to.BirthYear != nil && *to.BirthYear <= *from.BirthYear {
			out = append(out, LineageWarning{Kind: "older", Ashiqs: pair, Link: l.ID})
		}
		if from.Workflow != domain.WfPublished || to.Workflow != domain.WfPublished {
			out = append(out, LineageWarning{Kind: "hidden", Ashiqs: pair, Link: l.ID})
		}
		if l.Type == domain.RelTeacherOf {
			pupils[l.From] = append(pupils[l.From], l.To)
		}
	}
	out = append(out, cycles(people, pupils)...)
	for _, p := range people {
		if !tied[p.ID] {
			out = append(out, LineageWarning{Kind: "alone", Ashiqs: []string{p.ID}})
		}
	}
	return out
}

// cycles finds every ring of teachers once.
func cycles(people []LineageAshiq, pupils map[string][]string) []LineageWarning {
	var out []LineageWarning
	state := map[string]int{} // 1: on the way, 2: done
	var way []string
	var walk func(string)
	walk = func(id string) {
		state[id] = 1
		way = append(way, id)
		for _, next := range pupils[id] {
			switch state[next] {
			case 0:
				walk(next)
			case 1:
				ring := slices.Clone(way[slices.Index(way, next):])
				out = append(out, LineageWarning{Kind: "cycle", Bad: true, Ashiqs: ring})
			}
		}
		way = way[:len(way)-1]
		state[id] = 2
	}
	for _, p := range people {
		if state[p.ID] == 0 {
			walk(p.ID)
		}
	}
	return out
}
