// Package research reads the research packages in research/*/data (M1.6)
// and turns them into a store.Dataset for `api import`.
//
// Rules (EM, 2026-12-21):
//   - every record is imported as workflow=draft, whatever the package says;
//   - the `_research` block never becomes a public field: it is kept in the
//     item's editor_note as JSON, together with fields the model has no
//     column for;
//   - relations are created only when Relation.Valid() accepts them;
//   - candidates (ashiq-candidates.json) and relations to candidates are not
//     created, and a publication marked possibleDuplicateOf is folded into
//     the editor note of the record it duplicates;
//   - images: only usable=true ones, as references to upload.wikimedia.org.
//
// Read only maps and checks the packages; whether a relation's ends exist in
// the database is the caller's concern (cmd/api import).
package research

import (
	"cmp"
	"crypto/md5" // #nosec G501 -- MediaWiki file paths are the md5 of the name, not a security use
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// Report counts what Read imported and what it left out; safe to log.
type Report struct {
	Packages          []string
	Imported          map[domain.Kind]int
	Relations         int
	SkippedCandidates int // ashiq-candidates.json entries (the editors create them)
	SkippedDuplicates int // publications folded into the record they duplicate
	// SameAsDuplicates: of SkippedDuplicates, folded because title, authors
	// and year are equal to an earlier record (audit A-005), not marked.
	SameAsDuplicates int
	SkippedUntitled  int // publications without a title (audit A-006)
	SkippedImages    int // usable=false
	SkippedRelations int // invalid shape or pointing at a candidate
	DroppedSourceIDs int // sourceIds that name no source of the packages
	Poems            int // title-only poems from poems-elesger-index.json
	SkippedPoems     int // without title or with an unknown author
	// NotPoems are the ids earlier imports gave to section headings of the
	// poem index (QA #223). The import hides the ones it finds.
	NotPoems            []string
	CandidateRelations  int // relations to candidates, kept in the hava's editor note
	UnknownGenres       int
	UnknownPubTypes     int // mapped to "diger"
	RenamedSlugs        int // set by the caller (slug taken by another item)
	MissingRelationEnds int // set by the caller (end exists neither here nor in the database)
}

// ErrNoPackage means a directory holds none of the known package files.
var ErrNoPackage = errors.New("research: no package files in directory")

// genres and pubTypes are the taxonomy slugs the packages may use.
var (
	genres   = []string{"qosma", "gerayli", "tecnis", "ustadname", "dodaqdeymez", "divani", "dastan"}
	pubTypes = []string{"kitab", "monoqrafiya", "meqale", "dissertasiya", "konfrans-materiali", "arxiv-menbesi", "biblioqrafik-qeyd", "diger"}
)

// Goyce is the region recorded for the havas of havas-goyce.json.
const Goyce = "Göyçə"

// Read maps the packages in dirs, in order: a record read later replaces an
// earlier one with the same id (so the richer Göyçə package, read after the
// wiki package, wins for places).
func Read(now time.Time, dirs ...string) (store.Dataset, Report, error) {
	r := &reader{
		now: now.UTC().Truncate(time.Second),
		rep: Report{Imported: map[domain.Kind]int{}},
		ix:  map[domain.Kind]map[string]int{},

		candidateRel: map[domain.Ref][]json.RawMessage{},
	}
	for _, dir := range dirs {
		if err := r.readDir(dir); err != nil {
			return store.Dataset{}, r.rep, err
		}
	}
	r.finish()
	return r.d, r.rep, nil
}

type reader struct {
	now  time.Time
	pkg  string
	d    store.Dataset
	rep  Report
	ix   map[domain.Kind]map[string]int // kind → id → index in its slice
	dups map[string][]json.RawMessage   // publication id → duplicates folded into it
	// pubKey → id of the first publication with that normalised title,
	// authors and year; alias: folded id → kept id (A-005).
	pubKeys map[string]string
	alias   map[string]string
	notes   map[string]map[string]any // "kind/id" → editor note parts
	// candidateRel holds relations to candidates, by the end that exists.
	candidateRel map[domain.Ref][]json.RawMessage
}

func (r *reader) readDir(dir string) error {
	r.pkg = filepath.Base(filepath.Dir(filepath.Clean(dir)))
	steps := []struct {
		file string
		read func([]byte) error
	}{
		{"sources.json", r.sources},
		{"places.json", r.places},
		{"ashiqs.json", r.ashiqs},
		{"relations.json", r.relations},
		{"havas-goyce.json", r.havas},
		{"poems-elesger-index.json", r.poemIndex},
		{"publications.json", r.publications},
		{"images.json", r.images},
		{"goyce-overview.json", r.overview},
		{"asiq-meclisleri.json", r.meclisler},
		{"ashiq-candidates.json", r.candidates},
	}
	// The package files are read through an os.Root: only names inside dir.
	root, err := os.OpenRoot(dir)
	if err != nil {
		return err
	}
	defer func() { _ = root.Close() }()
	found := false
	for _, s := range steps {
		b, err := root.ReadFile(s.file)
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil {
			return err
		}
		found = true
		if err := s.read(b); err != nil {
			return fmt.Errorf("%s/%s: %w", r.pkg, s.file, err)
		}
	}
	if !found {
		return fmt.Errorf("%w: %s", ErrNoPackage, dir)
	}
	r.rep.Packages = append(r.rep.Packages, r.pkg)
	return nil
}

// --- editorial envelope ------------------------------------------------------

// envelope is the editorial part of every package record.
type envelope struct {
	SourceStatus domain.SourceStatus `json:"sourceStatus"`
	Rights       domain.Rights       `json:"rights"`
	Research     json.RawMessage     `json:"_research"`
}

func (r *reader) editorial(e envelope, defRights domain.Rights, sourceIDs []string) domain.Editorial {
	ed := domain.Editorial{
		Workflow: domain.WfDraft, SourceStatus: cmp.Or(e.SourceStatus, domain.SrcChecking),
		Rights: cmp.Or(e.Rights, defRights), SourceIDs: orEmpty(sourceIDs), UpdatedAt: r.now,
	}
	if !slices.Contains(domain.SourceStatuses, ed.SourceStatus) {
		ed.SourceStatus = domain.SrcChecking
	}
	if !slices.Contains(domain.AllRights, ed.Rights) {
		ed.Rights = domain.RightsUnknown
	}
	return ed
}

// note records a part of an item's editor note; finish serialises them.
func (r *reader) note(k domain.Kind, id, key string, v any) {
	if v == nil {
		return
	}
	if raw, ok := v.(json.RawMessage); ok && (len(raw) == 0 || string(raw) == "null") {
		return
	}
	if r.notes == nil {
		r.notes = map[string]map[string]any{}
	}
	k2 := string(k) + "/" + id
	if r.notes[k2] == nil {
		r.notes[k2] = map[string]any{"package": r.pkg}
	}
	r.notes[k2][key] = v
}

// --- generic upsert by id -----------------------------------------------------

// put stores x in *list, replacing an earlier record with the same id.
func put[T any](r *reader, k domain.Kind, list *[]T, id string, x T) {
	if r.ix[k] == nil {
		r.ix[k] = map[string]int{}
	}
	if i, ok := r.ix[k][id]; ok {
		(*list)[i] = x
		return
	}
	r.ix[k][id] = len(*list)
	*list = append(*list, x)
}

func (r *reader) has(k domain.Kind, id string) bool {
	_, ok := r.ix[k][id]
	return ok
}

// --- sources ------------------------------------------------------------------

func (r *reader) sources(b []byte) error {
	var xs []struct {
		envelope
		ID, Title                                  string
		Author, Year, Publisher, Place, URL, Pages *string
		CiteKind                                   *string `json:"citeKind"`
		Newspaper                                  *string
	}
	if err := json.Unmarshal(b, &xs); err != nil {
		return err
	}
	for _, x := range xs {
		var parts []string
		for _, p := range []*string{x.Author, x.Newspaper, x.Publisher, x.Place, x.Year, x.Pages} {
			if p != nil && strings.TrimSpace(*p) != "" {
				parts = append(parts, strings.TrimSpace(*p))
			}
		}
		title, link := splitTitle(x.Title)
		s := domain.Source{
			Editorial: r.editorial(x.envelope, domain.RightsOpen, nil), ID: x.ID, Title: title,
			SortKey: search.SortKey(title), Type: x.CiteKind, URL: x.URL,
		}
		if s.URL == nil && link != "" {
			s.URL = &link
		}
		if len(parts) > 0 {
			c := strings.Join(parts, ", ")
			s.Citation = &c
		}
		put(r, domain.KindSource, &r.d.Sources, x.ID, s)
	}
	return nil
}

// --- places -------------------------------------------------------------------

func (r *reader) places(b []byte) error {
	var xs []struct {
		envelope
		ID, Slug, Name             string
		Level                      domain.PlaceLevel
		ParentID                   *string `json:"parentId"`
		HistoricalName, ModernName *string
		AltNames                   []string `json:"altNames"`
	}
	if err := json.Unmarshal(b, &xs); err != nil {
		return err
	}
	for _, x := range xs {
		var res struct {
			Coord *struct{ Lat, Lon float64 } `json:"coord"`
		}
		_ = json.Unmarshal(x.Research, &res) // an absent or odd _research only means no coordinates
		p := domain.Place{
			Editorial: r.editorial(x.envelope, domain.RightsOpen, nil), ID: x.ID, Slug: cmp.Or(x.Slug, search.Slug(x.Name)),
			Name: x.Name, SortKey: search.SortKey(x.Name), HistName: x.HistoricalName, ModernName: x.ModernName,
			AltNames: orEmpty(x.AltNames), Level: x.Level, ParentID: x.ParentID,
		}
		if c := res.Coord; c != nil && c.Lat >= -90 && c.Lat <= 90 && c.Lon >= -180 && c.Lon <= 180 {
			p.Lat, p.Lon = &c.Lat, &c.Lon
		}
		put(r, domain.KindPlace, &r.d.Places, x.ID, p)
		r.note(domain.KindPlace, x.ID, "_research", x.Research)
	}
	return nil
}

// --- ashiqs -------------------------------------------------------------------

func (r *reader) ashiqs(b []byte) error {
	var xs []struct {
		envelope
		ID, Slug, DisplayName, Period string
		AltNames                      []string `json:"altNames"`
		Role                          domain.AshiqRole
		PlaceID                       *string `json:"placeId"`
		Genres                        []string
		BirthYear, DeathYear          *int
		SourceIDs                     []string `json:"sourceIds"`
	}
	if err := json.Unmarshal(b, &xs); err != nil {
		return err
	}
	for _, x := range xs {
		name := search.StripAshiqPrefix(x.DisplayName)
		var gs, other []string
		for _, g := range x.Genres {
			if slices.Contains(genres, g) {
				gs = append(gs, g)
			} else {
				other = append(other, g)
				r.rep.UnknownGenres++
			}
		}
		a := domain.Ashiq{
			Editorial: r.editorial(x.envelope, domain.RightsOpen, x.SourceIDs), ID: x.ID,
			Slug: cmp.Or(x.Slug, search.Slug(x.DisplayName)), DisplayName: x.DisplayName, Name: name,
			SortKey: search.SortKey(name), Letter: search.Letter(name), AltNames: orEmpty(x.AltNames),
			Role: x.Role, Period: x.Period, PlaceID: x.PlaceID, Genres: orEmpty(gs), Glyph: search.Letter(name),
			BirthYear: x.BirthYear, DeathYear: x.DeathYear,
		}
		put(r, domain.KindAshiq, &r.d.Ashiqs, x.ID, a)
		r.note(domain.KindAshiq, x.ID, "_research", x.Research)
		if len(other) > 0 {
			r.note(domain.KindAshiq, x.ID, "otherGenres", other)
		}
	}
	return nil
}

// --- relations ------------------------------------------------------------------

func (r *reader) relations(b []byte) error {
	var xs []domain.Relation
	if err := json.Unmarshal(b, &xs); err != nil {
		return err
	}
	var raws []json.RawMessage
	if err := json.Unmarshal(b, &raws); err != nil {
		return err
	}
	for i, x := range xs {
		// An end without an id is a candidate (no record yet): the relation
		// is kept in the editor note of the other end, for the editors.
		if x.From.ID == "" || x.To.ID == "" {
			r.rep.CandidateRelations++
			known := x.From
			if known.ID == "" {
				known = x.To
			}
			if known.ID != "" {
				r.candidateRel[known] = append(r.candidateRel[known], raws[i])
			}
			continue
		}
		r.relate(x)
	}
	return nil
}

// relate adds a relation when Relation.Valid() accepts it.
func (r *reader) relate(x domain.Relation) {
	x.Status = cmp.Or(x.Status, domain.SrcChecking)
	// A relation to a folded duplicate points at the kept record (A-005).
	if to, ok := r.alias[x.From.ID]; ok && x.From.Kind == domain.KindPublication {
		x.From.ID = to
	}
	if to, ok := r.alias[x.To.ID]; ok && x.To.Kind == domain.KindPublication {
		x.To.ID = to
	}
	if x.ID == "" || !x.Valid() || !slices.Contains(domain.SourceStatuses, x.Status) {
		r.rep.SkippedRelations++
		return
	}
	put(r, "relation", &r.d.Relations, x.ID, x)
}

// --- poem index -------------------------------------------------------------------

// poemGenre maps the genre folders of the poem index to poem_genre slugs;
// a form without its own slug (bağlama, müxəmməs, qəzəl) is "diger".
var poemGenre = map[string]string{
	"qoşmalar": "qosma", "gəraylılar": "gerayli", "təcnislər": "tecnis", "cığalı-təcnislər": "tecnis",
	"dodaqdəyməz-təcnislər": "dodaqdeymez", "divanilər": "divani", "dastanlar": "dastan",
}

// poemAuthors names the ashiq of the index's "author" field.
var poemAuthors = map[string]string{"Aşıq Ələsgər": "ashiq-elesger"}

// poemIndex reads poems-elesger-index.json: titles only (EM 23.12). The
// text is not in research, so the poem says «Mətn əlavə olunacaq» (the
// page's own empty state); the index entry's address goes to the note.
func (r *reader) poemIndex(b []byte) error {
	var xs []struct {
		Title     string `json:"title"`
		GenreSlug string `json:"genreSlug"`
		URL       string `json:"url"`
		Author    string `json:"author"`
	}
	if err := json.Unmarshal(b, &xs); err != nil {
		return err
	}
	// The index was read off a site whose menu stands on every page: the
	// address of a genre folder is a heading of the book, not a poem.
	folder := map[string]bool{}
	for _, x := range xs {
		folder[search.NFC(x.GenreSlug)] = true
	}
	seen := map[string]int{}
	for _, x := range xs {
		title := strings.TrimSpace(x.Title)
		ashiq, ok := poemAuthors[x.Author]
		if title == "" || !ok {
			r.rep.SkippedPoems++
			continue
		}
		genre := cmp.Or(poemGenre[x.GenreSlug], "diger")
		slug := cleanSlug(search.Slug(strings.TrimPrefix(ashiq, "ashiq-") + " " + title))
		if seen[slug]++; seen[slug] > 1 { // the same title twice in the index
			slug = fmt.Sprintf("%s-%d", slug, seen[slug])
		}
		id := "poem-" + slug
		if folder[search.NFC(path.Base(x.URL))] {
			r.rep.NotPoems = append(r.rep.NotPoems, id)
			continue
		}
		put(r, domain.KindPoem, &r.d.Poems, id, domain.Poem{
			Editorial: r.editorial(envelope{}, domain.RightsOpen, nil), ID: id, Slug: slug, Title: title, SortKey: search.SortKey(title),
			Genre: genre, IsEpic: genre == "dastan", Chapters: []string{}, Text: domain.PoemText{Variants: []domain.PoemVariant{}},
		})
		r.relate(domain.Relation{ID: "rel-author-" + slug, Type: domain.RelAuthorOf, From: domain.Ref{Kind: domain.KindAshiq, ID: ashiq},
			To: domain.Ref{Kind: domain.KindPoem, ID: id}})
		r.note(domain.KindPoem, id, "index", map[string]string{"url": x.URL, "genreFolder": x.GenreSlug, "author": x.Author})
		r.rep.Poems++
	}
	return nil
}

// --- havas ----------------------------------------------------------------------

func (r *reader) havas(b []byte) error {
	var xs []struct {
		envelope
		Name, Slug               string
		Group                    *string
		AltNames                 []string `json:"altNames"`
		Tuning, PoemForm, Region *string
		Relations                []struct {
			Type           domain.RelationType
			Ashiq          string
			AshiqCandidate string `json:"ashiqCandidate"`
			Note           *string
		}
	}
	if err := json.Unmarshal(b, &xs); err != nil {
		return err
	}
	for _, x := range xs {
		id := "hava-" + x.Slug
		region := Goyce
		h := domain.Hava{
			Editorial: r.editorial(x.envelope, domain.RightsOpen, nil), ID: id, Slug: x.Slug, Name: x.Name,
			SortKey: search.SortKey(x.Name), AltNames: orEmpty(x.AltNames), Group: deref(x.Group),
			Features: []domain.HavaFeature{}, Tuning: x.Tuning, PoemForm: x.PoemForm, Region: &region,
		}
		put(r, domain.KindHava, &r.d.Havas, id, h)
		r.note(domain.KindHava, id, "_research", x.Research)
		if x.Region != nil && *x.Region != Goyce {
			r.note(domain.KindHava, id, "region", *x.Region)
		}
		var candidates []any
		for _, rel := range x.Relations {
			if rel.Ashiq == "" {
				// A relation to a candidate: no record exists, the editors decide.
				candidates = append(candidates, rel)
				r.rep.CandidateRelations++
				continue
			}
			src, page := r.dictionary(rel.Type, x.Research)
			r.relate(domain.Relation{
				ID: fmt.Sprintf("rel-imp-%s-%s-%s", rel.Type, rel.Ashiq, x.Slug), Type: rel.Type, SourceID: src, Page: page,
				From: domain.Ref{Kind: domain.KindAshiq, ID: rel.Ashiq}, To: domain.Ref{Kind: domain.KindHava, ID: id},
				Status: domain.SrcChecking, Note: rel.Note,
			})
		}
		if len(candidates) > 0 {
			r.note(domain.KindHava, id, "candidateRelations", candidates)
		}
	}
	return nil
}

// dictionaryHost is the dictionary the havas were read from; the README of
// the package names it as the source of tunes and their creators.
const (
	dictionaryHost = "ashygart.musigi-dunya.az"
	dictionaryID   = "src-ashygart-musigi-dunya-az"
)

// dictionary is the source of a tie of a tune to an ashiq, and the page of
// it. «Attributed» ties are conclusions of the research, not words of the
// dictionary: they stay without a source, for the editors (QA #222).
func (r *reader) dictionary(t domain.RelationType, raw json.RawMessage) (source, page *string) {
	var x struct{ Src []string }
	if t == domain.RelAttributed || json.Unmarshal(raw, &x) != nil {
		return nil, nil
	}
	for _, s := range x.Src {
		u, err := url.Parse(s)
		if err != nil || u.Host != dictionaryHost {
			continue
		}
		if !r.has(domain.KindSource, dictionaryID) {
			const title = "Explanatory dictionary of ashyg art"
			home := "https://" + dictionaryHost + "/"
			put(r, domain.KindSource, &r.d.Sources, dictionaryID, domain.Source{
				Editorial: r.editorial(envelope{}, domain.RightsOpen, nil), ID: dictionaryID, Title: title,
				SortKey: search.SortKey(title), URL: &home,
			})
		}
		id, p := dictionaryID, strings.TrimPrefix(u.Path, "/")
		return &id, &p
	}
	return nil, nil
}

// --- publications -----------------------------------------------------------------

func (r *reader) publications(b []byte) error {
	var xs []struct {
		envelope
		ID, Slug, Title                             string
		Author                                      *string
		Year                                        *int
		PubType                                     string `json:"pubType"`
		Publisher, Place, Journal, Pages, ISBN, URL *string
		About                                       []string
		AboutGoyce                                  *bool `json:"aboutGoyce"`
	}
	var raws []json.RawMessage
	if err := json.Unmarshal(b, &raws); err != nil {
		return err
	}
	if err := json.Unmarshal(b, &xs); err != nil {
		return err
	}
	for i, x := range xs {
		var dup struct {
			Of string `json:"possibleDuplicateOf"`
		}
		_ = json.Unmarshal(x.Research, &dup) // absent _research: not a duplicate
		if strings.TrimSpace(x.Title) == "" {
			r.rep.SkippedUntitled++ // nothing to show or sort by (A-006)
			continue
		}
		// Unmarked exact duplicates across packages (A-005): same title,
		// authors and year, with an author or a year to compare. Folded
		// into the first record like a marked duplicate; nothing is lost.
		if dup.Of == "" && ((x.Author != nil && strings.TrimSpace(*x.Author) != "") || x.Year != nil) {
			key := search.Fold(strings.Join(strings.Fields(x.Title), " ")) + "\x00"
			if x.Author != nil {
				key += search.Fold(strings.Join(strings.Fields(*x.Author), " "))
			}
			if x.Year != nil {
				key += fmt.Sprintf("\x00%d", *x.Year)
			}
			if r.pubKeys == nil {
				r.pubKeys, r.alias = map[string]string{}, map[string]string{}
			}
			if first, ok := r.pubKeys[key]; ok && first != x.ID {
				dup.Of = first
				r.alias[x.ID] = first
				r.rep.SameAsDuplicates++
			} else {
				r.pubKeys[key] = x.ID
			}
		}
		if dup.Of != "" {
			if r.dups == nil {
				r.dups = map[string][]json.RawMessage{}
			}
			r.dups[dup.Of] = append(r.dups[dup.Of], raws[i])
			r.rep.SkippedDuplicates++
			if kept, ok := r.alias[x.ID]; ok {
				// Its "about" links stay, on the kept record (A-005).
				for _, a := range x.About {
					r.relate(domain.Relation{
						ID: fmt.Sprintf("rel-imp-about-%s-%s", kept, a), Type: domain.RelAbout,
						From: domain.Ref{Kind: domain.KindPublication, ID: kept}, To: domain.Ref{Kind: domain.KindAshiq, ID: a},
						Status: domain.SrcChecking,
					})
				}
			}
			continue
		}
		typ := x.PubType
		if !slices.Contains(pubTypes, typ) {
			r.rep.UnknownPubTypes++
			typ = "diger"
		}
		meta := map[string]any{}
		for k, v := range map[string]*string{"publisher": x.Publisher, "place": x.Place, "journal": x.Journal, "pages": x.Pages, "isbn": x.ISBN, "url": x.URL} {
			if v != nil && strings.TrimSpace(*v) != "" {
				meta[k] = strings.TrimSpace(*v)
			}
		}
		title, link := splitTitle(x.Title)
		if _, ok := meta["url"]; !ok && link != "" {
			meta["url"] = link
		}
		if x.AboutGoyce != nil {
			meta["aboutGoyce"] = *x.AboutGoyce
		}
		var authors []string
		if x.Author != nil && strings.TrimSpace(*x.Author) != "" {
			authors = []string{strings.TrimSpace(*x.Author)}
		}
		p := domain.Publication{
			Editorial: r.editorial(x.envelope, domain.RightsBiblioOnly, nil), ID: x.ID,
			Slug: cleanSlug(cmp.Or(x.Slug, strings.TrimPrefix(x.ID, "pub-"))), Title: title, SortKey: search.SortKey(title),
			Type: typ, Authors: orEmpty(authors), Year: x.Year, Meta: meta,
		}
		put(r, domain.KindPublication, &r.d.Publications, x.ID, p)
		r.note(domain.KindPublication, x.ID, "_research", x.Research)
		if typ != x.PubType {
			r.note(domain.KindPublication, x.ID, "pubType", x.PubType)
		}
		for _, a := range x.About {
			r.relate(domain.Relation{
				ID: fmt.Sprintf("rel-imp-about-%s-%s", x.ID, a), Type: domain.RelAbout,
				From: domain.Ref{Kind: domain.KindPublication, ID: x.ID}, To: domain.Ref{Kind: domain.KindAshiq, ID: a},
				Status: domain.SrcChecking,
			})
		}
	}
	return nil
}

var titleLink = regexp.MustCompile(`[\[(]*\s*(https?://[^\s\])]+)[\s\])]*`)

// splitTitle takes an address out of a title (QA #232). A title that is
// nothing but an address becomes the name of the page it leads to, or of
// the site.
func splitTitle(raw string) (title, link string) {
	raw = strings.TrimSpace(raw)
	m := titleLink.FindStringSubmatch(raw)
	if m == nil {
		return raw, ""
	}
	link = m[1]
	title = strings.Join(strings.Fields(strings.ReplaceAll(raw, m[0], " ")), " ")
	if title = strings.TrimRight(title, " —–-"); title != "" {
		return title, link
	}
	u, err := url.Parse(link)
	if err != nil {
		return raw, link
	}
	if last := path.Base(u.Path); strings.HasPrefix(u.Path, "/wiki/") && last != "" {
		return strings.ReplaceAll(last, "_", " "), link
	}
	return strings.TrimPrefix(u.Host, "www."), link
}

// wikiText cleans what the page of a Wikimedia file says: «date QS:…» is
// machine data, a style sheet is no date, «NaməlumUnknown author» is the
// same word twice and means that nobody knows (QA #233).
func wikiText(s *string) *string {
	t := trimmed(s)
	if t == nil {
		return nil
	}
	v, _, _ := strings.Cut(*t, "date QS:")
	v = strings.TrimSpace(v)
	if strings.Contains(v, "mw-parser-output") || strings.EqualFold(v, "naməlum") || strings.Contains(v, "Unknown author") {
		return nil
	}
	v = strings.TrimPrefix(strings.TrimPrefix(v, "User:"), "Taken on ")
	return trimmed(&v)
}

// --- images -----------------------------------------------------------------------

func (r *reader) images(b []byte) error {
	var xs []struct {
		For     string `json:"for"`
		File    string
		Page    *string
		License []string
		Author  *string
		Date    *string
		Usable  bool
		Rights  domain.Rights
		Note    *string
	}
	if err := json.Unmarshal(b, &xs); err != nil {
		return err
	}
	for _, x := range xs {
		if !x.Usable || x.File == "" {
			r.rep.SkippedImages++
			continue
		}
		title := strings.TrimSuffix(x.File, filepath.Ext(x.File))
		slug := search.Slug(title)
		id := "image-" + slug
		lic := make([]string, 0, len(x.License))
		for _, l := range x.License {
			if l = strings.TrimSpace(l); l != "" {
				lic = append(lic, l)
			}
		}
		subject := x.For
		im := domain.Image{
			Editorial: r.editorial(envelope{Rights: x.Rights}, domain.RightsOpen, nil), ID: id, Slug: slug,
			Title: title, SortKey: search.SortKey(title), File: x.File, URL: CommonsURL(x.File), PageURL: x.Page,
			Author: wikiText(x.Author), Licenses: lic, Taken: wikiText(x.Date), Subject: &subject,
		}
		put(r, domain.KindImage, &r.d.Images, id, im)
		if x.Note != nil {
			r.note(domain.KindImage, id, "note", *x.Note)
		}
	}
	return nil
}

// CommonsURL is the upload.wikimedia.org address MediaWiki gives a Commons
// file: /wikipedia/commons/<h>/<hh>/<Name>, where hh are the first two hex
// digits of the md5 of the name (spaces as underscores, first letter upper).
// Files that live only in a local Wikipedia (not on Commons) need another
// path; the editors check every picture before publication.
func CommonsURL(file string) string {
	name := strings.ReplaceAll(search.NFC(strings.TrimSpace(file)), " ", "_")
	if r, n := utf8.DecodeRuneInString(name); n > 0 {
		name = string(unicode.ToUpper(r)) + name[n:]
	}
	sum := md5.Sum([]byte(name)) // #nosec G401 -- see the import
	h := hex.EncodeToString(sum[:])
	return "https://upload.wikimedia.org/wikipedia/commons/" + h[:1] + "/" + h[:2] + "/" + url.PathEscape(name)
}

// --- pages -------------------------------------------------------------------------

type fact struct {
	Topic *string
	Text  string
	Src   []string
}

func facts(xs []fact) []domain.PageFact {
	out := make([]domain.PageFact, 0, len(xs))
	for _, f := range xs {
		out = append(out, domain.PageFact{Topic: f.Topic, Text: f.Text, Sources: orEmpty(f.Src)})
	}
	return out
}

func (r *reader) page(e envelope, id, slug, title string, order int, fs []fact, lists []domain.PageList) {
	p := domain.Page{
		Editorial: r.editorial(e, domain.RightsOpen, nil), ID: id, Slug: slug, Section: domain.SectionGoyce,
		Title: title, SortKey: fmt.Sprintf("%s-%04d", domain.SectionGoyce, order), Order: order,
		Facts: facts(fs), Lists: lists,
	}
	put(r, domain.KindPage, &r.d.Pages, id, p)
}

// The Göyçə pages keep the order of the section (TZ v2 §3.B).
const (
	orderUmumi     = 1
	orderMeclisler = 3
)

// List keys of the Göyçə pages; the UI titles them from its i18n.
const (
	ListChopin1829      = "chopin-1829-1832"
	ListDestroyed1826   = "destroyed-1826-1829"
	ListSazTunings      = "saz-tunings"
	listSourceSeparator = "; "
)

func (r *reader) overview(b []byte) error {
	var x struct {
		envelope
		ID, Slug, Title string
		Facts           []fact
		Chopin          []string `json:"chopinVillages1829"`
		Destroyed       []string `json:"destroyedVillages1826_1829"`
		ChopinSource    *string  `json:"chopinSource"`
	}
	if err := json.Unmarshal(b, &x); err != nil {
		return err
	}
	r.page(x.envelope, x.ID, x.Slug, x.Title, orderUmumi, x.Facts, []domain.PageList{
		{Key: ListChopin1829, Items: orEmpty(x.Chopin), Source: x.ChopinSource},
		{Key: ListDestroyed1826, Items: orEmpty(x.Destroyed)},
	})
	return nil
}

func (r *reader) meclisler(b []byte) error {
	var x struct {
		envelope
		ID, Slug, Title string
		Facts           []fact
		SazTunings      []struct{ Name, Alt string } `json:"sazTunings"`
		SazTuningsSrc   []string                     `json:"sazTuningsSrc"`
		Notes           *string
	}
	if err := json.Unmarshal(b, &x); err != nil {
		return err
	}
	tunings := make([]string, 0, len(x.SazTunings))
	for _, t := range x.SazTunings {
		if t.Alt != "" {
			tunings = append(tunings, t.Name+" ("+t.Alt+")")
		} else {
			tunings = append(tunings, t.Name)
		}
	}
	var src *string
	if len(x.SazTuningsSrc) > 0 {
		s := strings.Join(x.SazTuningsSrc, listSourceSeparator)
		src = &s
	}
	r.page(x.envelope, x.ID, x.Slug, x.Title, orderMeclisler, x.Facts, []domain.PageList{
		{Key: ListSazTunings, Items: tunings, Source: src},
	})
	if x.Notes != nil {
		r.note(domain.KindPage, x.ID, "notes", *x.Notes)
	}
	return nil
}

func (r *reader) candidates(b []byte) error {
	var xs []json.RawMessage
	if err := json.Unmarshal(b, &xs); err != nil {
		return err
	}
	r.rep.SkippedCandidates += len(xs)
	return nil
}

// --- finish ------------------------------------------------------------------------

// finish drops dangling source ids, adds located_in for ashiqs with a place
// (as the seed does), writes the editor notes and counts the result.
func (r *reader) finish() {
	for i := range r.d.Ashiqs {
		a := &r.d.Ashiqs[i]
		kept := a.SourceIDs[:0]
		for _, s := range a.SourceIDs {
			if r.has(domain.KindSource, s) {
				kept = append(kept, s)
			} else {
				r.rep.DroppedSourceIDs++
			}
		}
		a.SourceIDs = kept
		if a.PlaceID != nil {
			r.relate(domain.Relation{
				ID: "rel-imp-located-" + a.ID, Type: domain.RelLocatedIn, Status: domain.SrcChecking,
				From: domain.Ref{Kind: domain.KindAshiq, ID: a.ID}, To: domain.Ref{Kind: domain.KindPlace, ID: *a.PlaceID},
			})
		}
	}
	for ref, rels := range r.candidateRel {
		if r.has(ref.Kind, ref.ID) {
			r.note(ref.Kind, ref.ID, "candidateRelations", rels)
		}
	}
	for id, ds := range r.dups {
		if r.has(domain.KindPublication, id) {
			r.note(domain.KindPublication, id, "possibleDuplicates", ds)
		}
	}
	setNote := func(k domain.Kind, id string, ed *domain.Editorial) {
		if n, ok := r.notes[string(k)+"/"+id]; ok {
			b, err := json.Marshal(n)
			if err == nil {
				s := string(b)
				ed.EditorNote = &s
			}
		}
		r.rep.Imported[k]++
	}
	for i := range r.d.Sources {
		setNote(domain.KindSource, r.d.Sources[i].ID, &r.d.Sources[i].Editorial)
	}
	for i := range r.d.Places {
		setNote(domain.KindPlace, r.d.Places[i].ID, &r.d.Places[i].Editorial)
	}
	for i := range r.d.Ashiqs {
		setNote(domain.KindAshiq, r.d.Ashiqs[i].ID, &r.d.Ashiqs[i].Editorial)
	}
	for i := range r.d.Havas {
		setNote(domain.KindHava, r.d.Havas[i].ID, &r.d.Havas[i].Editorial)
	}
	for i := range r.d.Publications {
		setNote(domain.KindPublication, r.d.Publications[i].ID, &r.d.Publications[i].Editorial)
	}
	for i := range r.d.Poems {
		setNote(domain.KindPoem, r.d.Poems[i].ID, &r.d.Poems[i].Editorial)
	}
	for i := range r.d.Images {
		setNote(domain.KindImage, r.d.Images[i].ID, &r.d.Images[i].Editorial)
	}
	for i := range r.d.Pages {
		setNote(domain.KindPage, r.d.Pages[i].ID, &r.d.Pages[i].Editorial)
	}
	r.rep.Relations = len(r.d.Relations)
}

// --- helpers ------------------------------------------------------------------------

func orEmpty[T any](s []T) []T {
	if s == nil {
		return []T{}
	}
	return s
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func trimmed(s *string) *string {
	if s == nil {
		return nil
	}
	t := strings.TrimSpace(*s)
	if t == "" {
		return nil
	}
	return &t
}

// cleanSlug drops the hyphens a missing part of a research id leaves behind
// ("niyazli-ocagi-" when the year is unknown; audit A-007). Collisions are
// renamed by Reconcile as before.
func cleanSlug(s string) string {
	for strings.Contains(s, "--") {
		s = strings.ReplaceAll(s, "--", "-")
	}
	return strings.Trim(s, "-")
}
