package domain

import "slices"

// RelationType is a typed link between two content items (ARCHITECTURE §4).
type RelationType string

const (
	RelTeacherOf   RelationType = "teacher_of"   // ashiq → ashiq
	RelFamilyOf    RelationType = "family_of"    // ashiq → ashiq: father → son
	RelPeerOf      RelationType = "peer_of"      // ashiq — ashiq: sang together, met in a deyişmə
	RelCreated     RelationType = "created"      // ashiq → hava
	RelPerformed   RelationType = "performed"    // ashiq → hava
	RelAttributed  RelationType = "attributed"   // ashiq → hava
	RelAuthorOf    RelationType = "author_of"    // ashiq → poem | publication
	RelSungTo      RelationType = "sung_to"      // poem → hava
	RelParticipant RelationType = "participant"  // ashiq → media
	RelRecordingOf RelationType = "recording_of" // media → hava
	RelAbout       RelationType = "about"        // publication | media → ashiq | hava | poem
	RelLocatedIn   RelationType = "located_in"   // ashiq | archive → place
	RelPlays       RelationType = "plays"        // ashiq → instrument
	RelPlayedOn    RelationType = "played_on"    // hava | media → instrument
)

// AshiqHavaTypes are the three distinct ashiq → hava relations. They are
// never merged into one (product rule 3).
var AshiqHavaTypes = []RelationType{RelCreated, RelPerformed, RelAttributed}

// Unsourced reports a tie of a tune to an ashiq that names no source. Such a
// tie is no fact (the owner's rule): only the editors see it.
func (r Relation) Unsourced() bool {
	return slices.Contains(AshiqHavaTypes, r.Type) && (r.SourceID == nil || *r.SourceID == "")
}

// relationShapes lists which kinds each relation type may connect.
var relationShapes = map[RelationType][]struct{ From, To Kind }{
	RelTeacherOf:   {{KindAshiq, KindAshiq}},
	RelFamilyOf:    {{KindAshiq, KindAshiq}},
	RelPeerOf:      {{KindAshiq, KindAshiq}},
	RelCreated:     {{KindAshiq, KindHava}},
	RelPerformed:   {{KindAshiq, KindHava}},
	RelAttributed:  {{KindAshiq, KindHava}},
	RelAuthorOf:    {{KindAshiq, KindPoem}, {KindAshiq, KindPublication}},
	RelSungTo:      {{KindPoem, KindHava}},
	RelParticipant: {{KindAshiq, KindMedia}},
	RelRecordingOf: {{KindMedia, KindHava}},
	RelAbout:       {{KindPublication, KindAshiq}, {KindPublication, KindHava}, {KindPublication, KindPoem}, {KindMedia, KindAshiq}},
	RelLocatedIn:   {{KindAshiq, KindPlace}, {KindArchive, KindPlace}},
	RelPlays:       {{KindAshiq, KindInstrument}},
	RelPlayedOn:    {{KindHava, KindInstrument}, {KindMedia, KindInstrument}},
}

// Relation links two items. Status says how well the link itself is attested;
// an oral link is drawn dashed in the lineage graph.
type Relation struct {
	ID       string       `json:"id"`
	Type     RelationType `json:"type"`
	From     Ref          `json:"from"`
	To       Ref          `json:"to"`
	SourceID *string      `json:"sourceId"`
	Status   SourceStatus `json:"status"`
	Note     *string      `json:"note"`
	Page     *string      `json:"page,omitempty"`  // where in the source
	Years    *string      `json:"years,omitempty"` // when, as the source says
}

// Valid reports whether the relation connects kinds its type allows.
func (r Relation) Valid() bool {
	for _, s := range relationShapes[r.Type] {
		if s.From == r.From.Kind && s.To == r.To.Kind {
			return true
		}
	}
	return false
}
