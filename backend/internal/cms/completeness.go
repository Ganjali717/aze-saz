package cms

import (
	"encoding/json"
	"slices"
	"strings"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// rule lists the fields a finished item of a kind has (EM 23.12). required
// ones block publishing; both count in the percentage. Every item also needs
// decided rights and (except sources and pages) a source: Check adds them to
// the required ones.
type rule struct{ required, recommended []string }

var rules = map[domain.Kind]rule{
	// Many ashiqs will never have a portrait: the site shows the medallion.
	domain.KindAshiq:       {[]string{"displayName"}, []string{"role", "period", "placeId", "genres", "birthYear", "bio", "image"}},
	domain.KindHava:        {[]string{"name"}, []string{"group", "mode", "meter", "origin", "description", "tuning", "poemForm", "region"}},
	domain.KindPoem:        {[]string{"title", "text", "ashiqId"}, []string{"genre", "topic"}},
	domain.KindPublication: {[]string{"title", "type", "authors"}, []string{"year", "field", "abstract"}},
	domain.KindMedia:       {[]string{"title", "file"}, []string{"type", "author", "license", "recordedAt"}},
	domain.KindNotation:    {[]string{"title", "havaId"}, []string{"note"}},
	domain.KindPlace:       {[]string{"name", "level", "lat", "lon"}, []string{"parentId", "image"}},
	domain.KindSource:      {[]string{"title"}, []string{"type", "citation"}},
	domain.KindNews:        {[]string{"title", "date", "body"}, []string{"category", "lead", "image"}},
	domain.KindLesson:      {[]string{"title", "steps"}, []string{"category", "level"}},
	domain.KindArchive:     {[]string{"title"}, []string{"type", "description", "date"}},
	domain.KindPage:        {[]string{"title"}, []string{"lead", "body"}},
	domain.KindInstrument:  {[]string{"name"}, []string{"summary", "description", "history", "tradition", "strings", "frets", "parts", "image"}},
	domain.KindGlossary:    {[]string{"term", "definition"}, nil},
}

// UnknownFields are the dates of a kind that an editor may mark «naməlum».
var UnknownFields = map[domain.Kind][]string{
	domain.KindAshiq:       {"birthYear", "deathYear"},
	domain.KindMedia:       {"recordedAt"},
	domain.KindArchive:     {"date"},
	domain.KindNews:        {"date"},
	domain.KindPublication: {"year"},
}

// Readiness is how complete an item is: the filled share in percent and the
// names of the empty fields. An empty MissingRequired means it may be
// published.
type Readiness struct {
	Filled             int      `json:"filled"`
	MissingRequired    []string `json:"missingRequired"`
	MissingRecommended []string `json:"missingRecommended"`
}

// Facts is what Check needs besides the fields themselves.
type Facts struct {
	Rights    domain.Rights
	Sources   int
	Unknown   []string // fields marked «naməlum»
	HasFile   bool     // a media item: a processed upload
	HasAuthor bool     // a poem: an ashiq is its author
}

// Check applies the rules of the kind.
func Check(kind domain.Kind, fields map[string]any, x Facts) Readiness {
	out := Readiness{MissingRequired: []string{}, MissingRecommended: []string{}}
	has := func(f string) bool {
		switch f {
		case "file":
			return x.HasFile || filled(fields["youtube"])
		case "ashiqId":
			return x.HasAuthor
		case "sources":
			return x.Sources > 0
		case "rights":
			return x.Rights != domain.RightsUnknown && x.Rights != domain.RightsPending && x.Rights != ""
		case "parentId":
			// The mahal is the top of the hierarchy.
			return filled(fields[f]) || fields["level"] == string(domain.LevelMahal)
		case "body":
			// A page may consist of facts and lists instead of a text.
			return filled(fields[f]) || filled(fields["facts"]) || filled(fields["lists"])
		}
		return filled(fields[f]) || slices.Contains(x.Unknown, f)
	}
	r := rules[kind]
	required := slices.Clone(r.required)
	if kind != domain.KindSource && kind != domain.KindPage {
		required = append(required, "sources")
	}
	required = append(required, "rights")
	for _, f := range required {
		if !has(f) {
			out.MissingRequired = append(out.MissingRequired, f)
		}
	}
	for _, f := range r.recommended {
		if !has(f) {
			out.MissingRecommended = append(out.MissingRecommended, f)
		}
	}
	total := len(required) + len(r.recommended)
	out.Filled = (total - len(out.MissingRequired) - len(out.MissingRecommended)) * 100 / total
	return out
}

// ReadinessOf is Check for a loaded document.
func ReadinessOf(doc ItemDoc) Readiness {
	var fields map[string]any
	_ = json.Unmarshal(doc.Fields, &fields)
	return Check(doc.Kind, fields, Facts{
		Rights: doc.Editorial.Rights, Sources: len(doc.Editorial.SourceIDs), Unknown: doc.Editorial.Unknown, HasFile: doc.HasFile,
		HasAuthor: slices.ContainsFunc(doc.Relations, func(r domain.Relation) bool {
			return r.Type == domain.RelAuthorOf && r.From.Kind == domain.KindAshiq && r.To == domain.Ref{Kind: doc.Kind, ID: doc.ID}
		}),
	})
}

// ReadyToPublish refuses an item without its required fields and names them.
func ReadyToPublish(doc ItemDoc) error {
	if m := ReadinessOf(doc).MissingRequired; len(m) > 0 {
		return ValidationError{"required before publishing: " + strings.Join(m, ", ")}
	}
	return nil
}

// normUnknown keeps the marks that make sense: a date of this kind that is
// still empty.
func normUnknown(kind domain.Kind, fields map[string]any, marks []string) ([]string, error) {
	var out []string
	for _, f := range marks {
		if !slices.Contains(UnknownFields[kind], f) {
			return nil, ValidationError{"unknown fields: not a date of this type"}
		}
		if !filled(fields[f]) && !slices.Contains(out, f) {
			out = append(out, f)
		}
	}
	slices.Sort(out)
	return out, nil
}

func filled(v any) bool {
	switch x := v.(type) {
	case nil:
		return false
	case string:
		return strings.TrimSpace(x) != ""
	case []any:
		return len(x) > 0
	case map[string]any:
		for _, y := range x {
			if filled(y) {
				return true
			}
		}
		return false
	}
	return true
}
