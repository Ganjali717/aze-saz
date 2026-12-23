package cms

import "github.com/Ganjali717/aze-saz/backend/internal/domain"

// wanted lists, per kind, the fields a finished item has. Every item also
// needs decided rights and (except sources and pages) a source. The list
// shows the share as «Doluluq»; the editor's checklist (C3) uses the same
// rules.
var wanted = map[domain.Kind][]string{
	domain.KindAshiq:       {"displayName", "role", "period", "placeId", "genres", "birthYear", "bio", "portrait"},
	domain.KindHava:        {"name", "group", "mode", "meter", "origin", "description", "tuning", "poemForm", "region"},
	domain.KindPoem:        {"title", "genre", "topic", "text"},
	domain.KindPublication: {"title", "type", "authors", "year", "field", "abstract"},
	domain.KindMedia:       {"title", "type", "file", "author", "license", "recordedAt"},
	domain.KindNotation:    {"title", "havaId", "note"},
	domain.KindPlace:       {"name", "level", "parentId", "lat"},
	domain.KindSource:      {"title", "type", "citation"},
	domain.KindNews:        {"title", "category", "date", "lead", "body"},
	domain.KindLesson:      {"title", "category", "level", "steps"},
	domain.KindArchive:     {"title", "type", "description", "date"},
	domain.KindPage:        {"title", "lead", "body"},
	domain.KindInstrument:  {"name", "tradition", "strings", "frets", "parts", "images"},
	domain.KindGlossary:    {"term", "definition"},
}

// Completeness returns the filled share in percent and the names of the
// empty fields. hasFile: a media item has an uploaded file.
func Completeness(kind domain.Kind, fields map[string]any, rights domain.Rights, sources int, hasFile bool) (percent int, missing []string) {
	missing = []string{}
	total := 0
	check := func(name string, ok bool) {
		total++
		if !ok {
			missing = append(missing, name)
		}
	}
	for _, f := range wanted[kind] {
		switch f {
		case "file":
			check(f, hasFile || filled(fields["youtube"]))
		case "parentId":
			// The mahal is the top of the hierarchy.
			check(f, filled(fields[f]) || fields["level"] == string(domain.LevelMahal))
		case "body":
			// A page may consist of facts and lists instead of a text.
			check(f, filled(fields[f]) || filled(fields["facts"]) || filled(fields["lists"]))
		default:
			check(f, filled(fields[f]))
		}
	}
	if kind != domain.KindSource && kind != domain.KindPage {
		check("sources", sources > 0)
	}
	check("rights", rights != domain.RightsUnknown && rights != domain.RightsPending)
	return (total - len(missing)) * 100 / total, missing
}

func filled(v any) bool {
	switch x := v.(type) {
	case nil:
		return false
	case string:
		return x != ""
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
