package store

// Filterable and facetable fields of each collection. Every adapter must
// support exactly these names; the contract tests check it.
const (
	FieldRole      = "role"      // ashiq: domain.AshiqRole
	FieldPeriod    = "period"    // ashiq
	FieldPlace     = "place"     // ashiq: place slug, matches the place and its ancestors
	FieldGenre     = "genre"     // ashiq, poem: poem_genre slug
	FieldLetter    = "letter"    // ashiq, glossary: alphabet letter (search.Letter)
	FieldGroup     = "group"     // hava
	FieldFeature   = "feature"   // hava: domain.HavaFeature
	FieldPerformer = "performer" // hava: ashiq slug linked by created, performed or attributed
	FieldTopic     = "topic"     // poem
	FieldAuthor    = "author"    // poem: ashiq slug (author_of)
	FieldHava      = "hava"      // poem (sung_to), notation: hava slug
	FieldType      = "type"      // publication, media, archive: taxonomy slug
	FieldField     = "field"     // publication: discipline
	FieldRights    = "rights"    // publication: domain.Rights
	FieldKind      = "kind"      // media: domain.MediaKind
	FieldAshiq     = "ashiq"     // media: ashiq slug (participant)
	FieldLevel     = "level"     // place: domain.PlaceLevel
	FieldParent    = "parent"    // place: parent place slug
	FieldCategory  = "category"  // lesson, news: taxonomy slug
	FieldSection   = "section"   // page: domain.PageSection
	FieldRegion    = "region"    // hava: region the tune is tied to (e.g. Göyçə)
	FieldSubject   = "subject"   // image: ashiq slug, or "goyce" for pictures of places
)

// CollectionFields lists the fields of every collection, keyed by kind.
var CollectionFields = map[string][]string{
	"ashiq":       {FieldRole, FieldPeriod, FieldPlace, FieldGenre, FieldLetter},
	"hava":        {FieldGroup, FieldFeature, FieldPerformer, FieldRegion},
	"poem":        {FieldGenre, FieldTopic, FieldAuthor, FieldHava},
	"publication": {FieldType, FieldGroup, FieldField, FieldRights},
	"media":       {FieldType, FieldKind, FieldAshiq},
	"notation":    {FieldHava},
	"place":       {FieldLevel, FieldParent},
	"archive":     {FieldType},
	"lesson":      {FieldCategory},
	"news":        {FieldCategory},
	"page":        {FieldSection},
	"source":      {},
	"glossary":    {FieldLetter},
	"instrument":  {},
	"image":       {FieldSubject},
}
