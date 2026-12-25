// Package derive computes the values every store adapter keeps next to an
// item: its sort key, its folded search text and its filter fields (including
// fields derived from relations and the place hierarchy). The memory adapter
// uses them directly; the postgres adapter writes them to the items and
// item_fields tables. One implementation keeps both adapters identical.
package derive

import (
	"strings"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// Row is the derived index entry of one item.
type Row struct {
	Kind       domain.Kind
	ID         string
	Slug       string
	SortKey    string
	SearchNorm string
	Editorial  domain.Editorial
	Fields     map[string][]string
	NoText     bool // a poem of which only the title is known
}

// Index resolves ids to slugs, place parents and relations of a dataset.
type Index struct {
	slugByID  map[domain.Kind]map[string]string
	parentOf  map[string]*string
	relations []domain.Relation
}

// NewIndex indexes d.
func NewIndex(d store.Dataset) *Index {
	ix := &Index{slugByID: map[domain.Kind]map[string]string{}, parentOf: map[string]*string{}, relations: d.Relations}
	add := func(k domain.Kind, id, slug string) {
		if ix.slugByID[k] == nil {
			ix.slugByID[k] = map[string]string{}
		}
		ix.slugByID[k][id] = slug
	}
	for _, a := range d.Ashiqs {
		add(domain.KindAshiq, a.ID, a.Slug)
	}
	for _, h := range d.Havas {
		add(domain.KindHava, h.ID, h.Slug)
	}
	for _, p := range d.Places {
		add(domain.KindPlace, p.ID, p.Slug)
		ix.parentOf[p.ID] = p.ParentID
	}
	return ix
}

func fold(parts ...string) string { return search.Fold(strings.Join(parts, " ")) }

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func nonEmpty(s string) []string {
	if s == "" {
		return nil
	}
	return []string{s}
}

func optional(s *string) []string {
	if s == nil {
		return nil
	}
	return []string{*s}
}

func (ix *Index) slugs(k domain.Kind, ids []string) []string {
	out := make([]string, 0, len(ids))
	for _, id := range ids {
		if s, ok := ix.slugByID[k][id]; ok {
			out = append(out, s)
		}
	}
	return out
}

// from returns the From ids of relations of the given types pointing at (kind, id).
func (ix *Index) from(kind domain.Kind, id string, types ...domain.RelationType) []string {
	var out []string
	for _, r := range ix.relations {
		if r.To.Kind == kind && r.To.ID == id && has(types, r.Type) && !r.Unsourced() {
			out = append(out, r.From.ID)
		}
	}
	return out
}

// to returns the To ids of relations of the given types starting at (kind, id).
func (ix *Index) to(kind domain.Kind, id string, types ...domain.RelationType) []string {
	var out []string
	for _, r := range ix.relations {
		if r.From.Kind == kind && r.From.ID == id && has(types, r.Type) {
			out = append(out, r.To.ID)
		}
	}
	return out
}

// placeChain returns the slugs of a place and all its ancestors, so a filter
// by mahal also matches items of its villages.
func (ix *Index) placeChain(id *string) []string {
	var ids []string
	for seen := map[string]bool{}; id != nil && !seen[*id]; id = ix.parentOf[*id] {
		seen[*id] = true
		ids = append(ids, *id)
	}
	return ix.slugs(domain.KindPlace, ids)
}

func has(types []domain.RelationType, t domain.RelationType) bool {
	for _, x := range types {
		if x == t {
			return true
		}
	}
	return false
}

func row(k domain.Kind, id, slug, key string, e domain.Editorial, text string, fields map[string][]string) Row {
	if fields == nil {
		fields = map[string][]string{}
	}
	return Row{Kind: k, ID: id, Slug: slug, SortKey: key, SearchNorm: text, Editorial: e, Fields: fields}
}

// Ashiq derives an ashiq row.
func (ix *Index) Ashiq(a domain.Ashiq) Row {
	return row(domain.KindAshiq, a.ID, a.Slug, a.SortKey, a.Editorial,
		fold(append([]string{a.DisplayName, a.Name}, a.AltNames...)...),
		map[string][]string{
			store.FieldRole:   {string(a.Role)},
			store.FieldPeriod: {a.Period},
			store.FieldPlace:  ix.placeChain(a.PlaceID),
			store.FieldGenre:  a.Genres,
			store.FieldLetter: {a.Letter},
		})
}

// Hava derives a hava row; performer covers created, performed and attributed,
// each with a source.
func (ix *Index) Hava(h domain.Hava) Row {
	features := make([]string, len(h.Features))
	for i, x := range h.Features {
		features[i] = string(x)
	}
	return row(domain.KindHava, h.ID, h.Slug, h.SortKey, h.Editorial,
		fold(append([]string{h.Name}, h.AltNames...)...),
		map[string][]string{
			store.FieldGroup:     nonEmpty(h.Group),
			store.FieldFeature:   features,
			store.FieldPerformer: ix.slugs(domain.KindAshiq, ix.from(domain.KindHava, h.ID, domain.AshiqHavaTypes...)),
			store.FieldRegion:    optional(h.Region),
		})
}

// Poem derives a poem row.
func (ix *Index) Poem(p domain.Poem) Row {
	r := row(domain.KindPoem, p.ID, p.Slug, p.SortKey, p.Editorial, fold(p.Title, deref(p.Topic)),
		map[string][]string{
			store.FieldGenre:  {p.Genre},
			store.FieldTopic:  optional(p.Topic),
			store.FieldAuthor: ix.slugs(domain.KindAshiq, ix.from(domain.KindPoem, p.ID, domain.RelAuthorOf)),
			store.FieldHava:   ix.slugs(domain.KindHava, ix.to(domain.KindPoem, p.ID, domain.RelSungTo)),
		})
	r.NoText = p.Text.Empty()
	return r
}

// Publication derives a publication row.
func (ix *Index) Publication(p domain.Publication) Row {
	return row(domain.KindPublication, p.ID, p.Slug, p.SortKey, p.Editorial,
		fold(append([]string{p.Title, deref(p.Field)}, p.Authors...)...),
		map[string][]string{
			store.FieldType:   {p.Type},
			store.FieldGroup:  publicationGroup(p.Type),
			store.FieldField:  optional(p.Field),
			store.FieldRights: {string(p.Rights)},
		})
}

// publicationGroup puts the types under «Kitablar» and «Məqalələr»; the
// rest (theses, archive sources, notes) is found by its type.
func publicationGroup(pubType string) []string {
	switch pubType {
	case "kitab", "monoqrafiya":
		return []string{"kitablar"}
	case "meqale", "konfrans-materiali":
		return []string{"meqaleler"}
	}
	return nil
}

// Media derives a media row.
func (ix *Index) Media(m domain.MediaAsset) Row {
	return row(domain.KindMedia, m.ID, m.Slug, m.SortKey, m.Editorial, fold(m.Title),
		map[string][]string{
			store.FieldType:  {m.Type},
			store.FieldKind:  {string(m.Kind)},
			store.FieldAshiq: ix.slugs(domain.KindAshiq, ix.from(domain.KindMedia, m.ID, domain.RelParticipant)),
		})
}

// Notation derives a notation row.
func (ix *Index) Notation(n domain.Notation) Row {
	return row(domain.KindNotation, n.ID, n.Slug, n.SortKey, n.Editorial, fold(n.Title),
		map[string][]string{store.FieldHava: ix.slugs(domain.KindHava, []string{n.HavaID})})
}

// Place derives a place row.
func (ix *Index) Place(p domain.Place) Row {
	var parent []string
	if p.ParentID != nil {
		parent = ix.slugs(domain.KindPlace, []string{*p.ParentID})
	}
	return row(domain.KindPlace, p.ID, p.Slug, p.SortKey, p.Editorial,
		fold(append([]string{p.Name, deref(p.HistName), deref(p.ModernName)}, p.AltNames...)...),
		map[string][]string{store.FieldLevel: {string(p.Level)}, store.FieldParent: parent})
}

// Archive derives an archive row.
func (ix *Index) Archive(a domain.ArchiveItem) Row {
	return row(domain.KindArchive, a.ID, a.Slug, a.SortKey, a.Editorial, fold(a.Title, deref(a.Description)),
		map[string][]string{store.FieldType: {a.Type}})
}

// Lesson derives a lesson row.
func (ix *Index) Lesson(l domain.Lesson) Row {
	return row(domain.KindLesson, l.ID, l.Slug, l.SortKey, l.Editorial, fold(l.Title),
		map[string][]string{store.FieldCategory: {l.Category}})
}

// News derives a news row.
func (ix *Index) News(n domain.News) Row {
	return row(domain.KindNews, n.ID, n.Slug, n.SortKey, n.Editorial, fold(n.Title, n.Lead),
		map[string][]string{store.FieldCategory: {n.Category}})
}

// Page derives a page row.
func (ix *Index) Page(p domain.Page) Row {
	return row(domain.KindPage, p.ID, p.Slug, p.SortKey, p.Editorial, fold(p.Title, deref(p.Lead)),
		map[string][]string{store.FieldSection: {string(p.Section)}})
}

// Source derives a source row; sources are addressed by id.
func (ix *Index) Source(s domain.Source) Row {
	return row(domain.KindSource, s.ID, s.ID, s.SortKey, s.Editorial, fold(s.Title), nil)
}

// Glossary derives a glossary row.
func (ix *Index) Glossary(g domain.GlossaryTerm) Row {
	return row(domain.KindGlossary, g.ID, g.Slug, g.SortKey, g.Editorial, fold(g.Term, deref(g.Definition)),
		map[string][]string{store.FieldLetter: {search.Letter(g.Term)}})
}

// ImageSubjectPlace is the subject field value of pictures of places (the
// research package names places in free text, not by id).
const ImageSubjectPlace = "place"

// Image derives an image row. Its subject field is the ashiq slug for
// portraits and ImageSubjectPlace for pictures of places.
func (ix *Index) Image(im domain.Image) Row {
	var subject []string
	if s := deref(im.Subject); s != "" {
		if slug, ok := ix.slugByID[domain.KindAshiq][s]; ok {
			subject = []string{slug}
		} else if strings.HasPrefix(s, "place:") {
			subject = []string{ImageSubjectPlace}
		}
	}
	return row(domain.KindImage, im.ID, im.Slug, im.SortKey, im.Editorial,
		fold(im.Title, deref(im.Author)), map[string][]string{store.FieldSubject: subject})
}

// Instrument derives an instrument row.
func (ix *Index) Instrument(i domain.Instrument) Row {
	return row(domain.KindInstrument, i.ID, i.Slug, i.SortKey, i.Editorial,
		fold(append([]string{i.Name}, i.AltNames...)...), nil)
}

// All derives the rows of every item in d.
func All(d store.Dataset) []Row {
	ix := NewIndex(d)
	var rows []Row
	add := func(r Row) { rows = append(rows, r) }
	for _, x := range d.Sources {
		add(ix.Source(x))
	}
	for _, x := range d.Places {
		add(ix.Place(x))
	}
	for _, x := range d.Ashiqs {
		add(ix.Ashiq(x))
	}
	for _, x := range d.Havas {
		add(ix.Hava(x))
	}
	for _, x := range d.Poems {
		add(ix.Poem(x))
	}
	for _, x := range d.Publications {
		add(ix.Publication(x))
	}
	for _, x := range d.Media {
		add(ix.Media(x))
	}
	for _, x := range d.Notations {
		add(ix.Notation(x))
	}
	for _, x := range d.Archive {
		add(ix.Archive(x))
	}
	for _, x := range d.Lessons {
		add(ix.Lesson(x))
	}
	for _, x := range d.News {
		add(ix.News(x))
	}
	for _, x := range d.Pages {
		add(ix.Page(x))
	}
	for _, x := range d.Glossary {
		add(ix.Glossary(x))
	}
	for _, x := range d.Instruments {
		add(ix.Instrument(x))
	}
	for _, x := range d.Images {
		add(ix.Image(x))
	}
	return rows
}
