// Package seed loads the sample content taken from prototype v2. The data
// lives in data/*.json, embedded into the binary, and is loaded only in
// development and staging — never in production (DECISIONS 2026-12-21).
//
// Every item is published directly, marked isSample (except the real mahal
// "Göyçə"), and points at one placeholder source with status "checking", so
// the publication invariants of the service hold for seeded data too.
package seed

import (
	"embed"
	"encoding/json"
	"fmt"
	"strconv"
	"time"

	"golang.org/x/text/unicode/norm"

	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

//go:embed data/*.json
var files embed.FS

// PlaceholderSourceID is the source every seeded item and relation cites.
const PlaceholderSourceID = "source-pending"

// seededAt is the fixed UpdatedAt of seeded items, so ETags stay stable
// across restarts.
var seededAt = time.Date(2026, 12, 21, 0, 0, 0, 0, time.UTC)

// SampleAllowed reports whether the synthetic «Nümunə» items (api seed,
// demo media) may be created: development only. Staging shows real research
// data and production neither (EM 22.12).
func SampleAllowed(env config.Env) bool { return env == config.EnvDevelopment }

// Enabled reports whether the seed may be loaded in env. Production never
// loads sample data.
func Enabled(env config.Env) bool {
	return env == config.EnvDevelopment || env == config.EnvStaging
}

// Load parses the embedded seed and validates it.
func Load() (store.Dataset, error) {
	var l loader
	d, err := l.load()
	if err != nil {
		return store.Dataset{}, err
	}
	if err := Validate(d); err != nil {
		return store.Dataset{}, fmt.Errorf("seed: %w", err)
	}
	return d, nil
}

type loader struct {
	relations []domain.Relation
	err       error
}

// read decodes data/<name>.json after normalising it to NFC.
func (l *loader) read(name string, v any) {
	if l.err != nil {
		return
	}
	raw, err := files.ReadFile("data/" + name + ".json")
	if err != nil {
		l.err = err
		return
	}
	if err := json.Unmarshal(norm.NFC.Bytes(raw), v); err != nil {
		l.err = fmt.Errorf("seed: %s.json: %w", name, err)
	}
}

func (l *loader) relate(t domain.RelationType, from domain.Ref, to domain.Ref) {
	src := PlaceholderSourceID
	l.relations = append(l.relations, domain.Relation{
		ID: "rel-" + strconv.Itoa(len(l.relations)+1), Type: t, From: from, To: to,
		SourceID: &src, Status: domain.SrcChecking,
	})
}

// meta is the editorial part every seed record may override.
type meta struct {
	SourceStatus domain.SourceStatus `json:"sourceStatus"`
	Rights       domain.Rights       `json:"rights"`
	IsSample     *bool               `json:"isSample"`
}

func (m meta) editorial() domain.Editorial {
	e := domain.Editorial{
		Workflow: domain.WfPublished, SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen,
		SourceIDs: []string{PlaceholderSourceID}, IsSample: true, UpdatedAt: seededAt,
	}
	if m.SourceStatus != "" {
		e.SourceStatus = m.SourceStatus
	}
	if m.Rights != "" {
		e.Rights = m.Rights
	}
	if m.IsSample != nil {
		e.IsSample = *m.IsSample
	}
	return e
}

func ref(k domain.Kind, id string) domain.Ref { return domain.Ref{Kind: k, ID: id} }

func slugOr(slug, from string) string {
	if slug != "" {
		return slug
	}
	return search.Slug(from)
}

func orEmpty[T any](s []T) []T {
	if s == nil {
		return []T{}
	}
	return s
}

// Reference returns the system reference lists (genres, publication and
// media types, …): not sample data, every environment needs them
// (`api reference sync`, EM 22.12).
func Reference() ([]domain.Taxonomy, error) {
	var l loader
	out := l.taxonomies()
	return out, l.err
}

func (l *loader) taxonomies() []domain.Taxonomy {
	var tax map[domain.TaxonomyKind][]struct {
		Slug    string `json:"slug"`
		Label   string `json:"label"`
		IsOther bool   `json:"isOther"`
	}
	l.read("taxonomies", &tax)
	var out []domain.Taxonomy
	for _, kind := range domain.TaxonomyKinds {
		for i, t := range tax[kind] {
			out = append(out, domain.Taxonomy{
				Kind: kind, Slug: t.Slug, Label: domain.LocalizedText{AZ: t.Label}, Order: i + 1, IsOther: t.IsOther,
			})
		}
	}
	return out
}

func (l *loader) load() (store.Dataset, error) {
	var d store.Dataset
	d.Taxonomies = l.taxonomies()

	var places []struct {
		meta
		ID, Slug, Name string
		Level          domain.PlaceLevel
		Parent         *string
		MapX, MapY     *float64
	}
	l.read("places", &places)
	for _, p := range places {
		d.Places = append(d.Places, domain.Place{
			Editorial: p.editorial(), ID: p.ID, Slug: slugOr(p.Slug, p.Name), Name: p.Name,
			SortKey: search.SortKey(p.Name), Level: p.Level, ParentID: p.Parent, MapX: p.MapX, MapY: p.MapY,
			AltNames: []string{},
		})
	}

	var ashiqs []struct {
		meta
		ID, DisplayName, Period string
		Role                    domain.AshiqRole
		Place, Teacher          *string
		Genres                  []string
	}
	l.read("ashiqs", &ashiqs)
	for _, a := range ashiqs {
		name := search.StripAshiqPrefix(a.DisplayName)
		d.Ashiqs = append(d.Ashiqs, domain.Ashiq{
			Editorial: a.editorial(), ID: a.ID, Slug: search.Slug(a.DisplayName),
			DisplayName: a.DisplayName, Name: name, SortKey: search.SortKey(name), Letter: search.Letter(name),
			AltNames: []string{}, Role: a.Role, Period: a.Period, PlaceID: a.Place,
			Genres: orEmpty(a.Genres), Glyph: search.Letter(name),
		})
		if a.Teacher != nil {
			l.relate(domain.RelTeacherOf, ref(domain.KindAshiq, *a.Teacher), ref(domain.KindAshiq, a.ID))
		}
		if a.Place != nil {
			l.relate(domain.RelLocatedIn, ref(domain.KindAshiq, a.ID), ref(domain.KindPlace, *a.Place))
		}
	}

	var havas []struct {
		meta
		ID, Slug, Name, Group string
		AltNames              []string
		Features              []domain.HavaFeature
		Ashiqs                []string
	}
	l.read("havas", &havas)
	for _, h := range havas {
		d.Havas = append(d.Havas, domain.Hava{
			Editorial: h.editorial(), ID: h.ID, Slug: slugOr(h.Slug, h.Name), Name: h.Name,
			SortKey: search.SortKey(h.Name), AltNames: orEmpty(h.AltNames), Group: h.Group,
			Features: orEmpty(h.Features),
		})
		// The prototype does not say how each ashiq relates to a hava, so the
		// weakest claim is seeded (DECISIONS: attributed, checking).
		for _, a := range h.Ashiqs {
			l.relate(domain.RelAttributed, ref(domain.KindAshiq, a), ref(domain.KindHava, h.ID))
		}
	}

	var notations []struct {
		meta
		ID, Slug, Title, Hava string
	}
	l.read("notations", &notations)
	for _, n := range notations {
		d.Notations = append(d.Notations, domain.Notation{
			Editorial: n.editorial(), ID: n.ID, Slug: slugOr(n.Slug, n.Title), Title: n.Title,
			SortKey: search.SortKey(n.Title), HavaID: n.Hava,
		})
	}

	var poems []struct {
		meta
		ID, Title, Genre, Author, Hava string
		Topic                          *string
		IsEpic                         bool
		Text                           string
	}
	l.read("poems", &poems)
	for _, p := range poems {
		d.Poems = append(d.Poems, domain.Poem{
			Editorial: p.editorial(), ID: p.ID, Slug: search.Slug(p.Title), Title: p.Title,
			SortKey: search.SortKey(p.Title), Genre: p.Genre, Topic: p.Topic, IsEpic: p.IsEpic,
			Chapters: []string{}, Text: domain.PoemText{Published: &p.Text, Variants: []domain.PoemVariant{}},
		})
		l.relate(domain.RelAuthorOf, ref(domain.KindAshiq, p.Author), ref(domain.KindPoem, p.ID))
		l.relate(domain.RelSungTo, ref(domain.KindPoem, p.ID), ref(domain.KindHava, p.Hava))
	}

	var pubs []struct {
		meta
		ID, Title, Type string
		Authors         []string
		Field           *string
	}
	l.read("publications", &pubs)
	for _, p := range pubs {
		d.Publications = append(d.Publications, domain.Publication{
			Editorial: p.editorial(), ID: p.ID, Slug: search.Slug(p.Title), Title: p.Title,
			SortKey: search.SortKey(p.Title), Type: p.Type, Authors: orEmpty(p.Authors), Field: p.Field,
			Meta: map[string]any{},
		})
	}

	var media []struct {
		meta
		ID, Title, Type, Ashiq string
		Kind                   domain.MediaKind
	}
	l.read("media", &media)
	for _, m := range media {
		d.Media = append(d.Media, domain.MediaAsset{
			Editorial: m.editorial(), ID: m.ID, Slug: search.Slug(m.Title), Title: m.Title,
			SortKey: search.SortKey(m.Title), Type: m.Type, Kind: m.Kind,
		})
		l.relate(domain.RelParticipant, ref(domain.KindAshiq, m.Ashiq), ref(domain.KindMedia, m.ID))
	}

	var archive []struct {
		meta
		ID, Title, Type, Glyph string
	}
	l.read("archive", &archive)
	for _, a := range archive {
		d.Archive = append(d.Archive, domain.ArchiveItem{
			Editorial: a.editorial(), ID: a.ID, Slug: search.Slug(a.Title), Title: a.Title,
			SortKey: search.SortKey(a.Title), Type: a.Type, Glyph: a.Glyph,
		})
	}

	var lessons []struct {
		meta
		ID, Title, Category, Level string
		Steps                      []string
	}
	l.read("lessons", &lessons)
	for _, x := range lessons {
		d.Lessons = append(d.Lessons, domain.Lesson{
			Editorial: x.editorial(), ID: x.ID, Slug: search.Slug(x.Title), Title: x.Title,
			SortKey: search.SortKey(x.Title), Category: x.Category, Level: x.Level, Steps: orEmpty(x.Steps),
		})
	}

	var news []struct {
		meta
		ID, Title, Category, Lead string
		Order                     int
	}
	l.read("news", &news)
	for _, n := range news {
		d.News = append(d.News, domain.News{
			Editorial: n.editorial(), ID: n.ID, Slug: search.Slug(n.Title), Title: n.Title,
			// Newest first: no dates yet, so the editorial order decides.
			SortKey: fmt.Sprintf("%08d", 99999999-n.Order), Category: n.Category, Lead: n.Lead,
		})
	}

	var pages []struct {
		meta
		ID, Slug, Title string
		Section         domain.PageSection
		Order           int
		Lead            *string
	}
	l.read("pages", &pages)
	for _, p := range pages {
		d.Pages = append(d.Pages, domain.Page{
			Editorial: p.editorial(), ID: p.ID, Slug: slugOr(p.Slug, p.Title), Section: p.Section,
			Title: p.Title, SortKey: fmt.Sprintf("%s-%04d", p.Section, p.Order), Order: p.Order, Lead: p.Lead,
			Facts: []domain.PageFact{}, Lists: []domain.PageList{},
		})
	}

	var sources []struct {
		meta
		ID, Title string
	}
	l.read("sources", &sources)
	for _, s := range sources {
		e := s.editorial()
		e.SourceIDs = []string{}
		d.Sources = append(d.Sources, domain.Source{Editorial: e, ID: s.ID, Title: s.Title, SortKey: search.SortKey(s.Title)})
	}

	var glossary []struct {
		meta
		ID, Slug, Term string
		Definition     *string
	}
	l.read("glossary", &glossary)
	for _, g := range glossary {
		d.Glossary = append(d.Glossary, domain.GlossaryTerm{
			Editorial: g.editorial(), ID: g.ID, Slug: slugOr(g.Slug, g.Term), Term: g.Term,
			SortKey: search.SortKey(g.Term), Definition: g.Definition,
		})
	}

	var instruments []struct {
		meta
		ID, Slug, Name string
		AltNames       []string
		Parts          []domain.InstrumentPart
	}
	l.read("instruments", &instruments)
	for _, i := range instruments {
		d.Instruments = append(d.Instruments, domain.Instrument{
			Editorial: i.editorial(), ID: i.ID, Slug: slugOr(i.Slug, i.Name), Name: i.Name,
			SortKey: search.SortKey(i.Name), AltNames: orEmpty(i.AltNames), Parts: orEmpty(i.Parts), Images: []string{},
		})
	}

	real := l.items()
	d.Sources = append(d.Sources, real.Sources...)
	d.Instruments = append(d.Instruments, real.Instruments...)

	var featured struct {
		Ashiqs, Havas []string
		HavaOfWeek    *struct {
			Hava     string
			From, To *string
		}
	}
	l.read("featured", &featured)
	d.Featured = domain.Featured{AshiqIDs: orEmpty(featured.Ashiqs), HavaIDs: orEmpty(featured.Havas)}
	if w := featured.HavaOfWeek; w != nil {
		d.Featured.HavaOfWeek = &domain.HavaOfWeek{HavaID: w.Hava, From: w.From, To: w.To}
	}

	d.Relations = l.relations
	return d, l.err
}
