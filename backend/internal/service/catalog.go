package service

import (
	"context"
	"errors"
	"slices"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

var (
	// ErrNotFound means the requested item does not exist or is not public.
	ErrNotFound = errors.New("not found")
	// ErrBadQuery means the request parameters are invalid.
	ErrBadQuery = errors.New("bad query")
)

const pub = store.PublicOnly

// Catalog serves the public read API.
type Catalog struct {
	s     store.Store
	now   func() time.Time
	files MediaFilesFunc
	pdfs  PDFFilesFunc
	// translations is nil without a CMS: every text is Azerbaijani.
	translations TranslationsFunc
}

// MediaFilesFunc returns playable file URLs for media items (M3.5). It sees
// each item's rights and returns nothing for restricted material.
type MediaFilesFunc func(ctx context.Context, items []domain.MediaAsset) (map[string]*domain.MediaFiles, error)

// WithMediaFiles makes media cards carry their files.
func (c *Catalog) WithMediaFiles(f MediaFilesFunc) *Catalog {
	c.files = f
	return c
}

// PDFFile is where the original of a document lies.
type PDFFile struct {
	Bucket, Key string
	Bytes       int64
}

// PDFFilesFunc finds the stored PDFs among media items, by id. A file that
// has not passed the virus scan is not stored, so it is not among them.
type PDFFilesFunc func(ctx context.Context, mediaIDs []string) (map[string]PDFFile, error)

// WithPDFs lets publications be read on the site.
func (c *Catalog) WithPDFs(f PDFFilesFunc) *Catalog {
	c.pdfs = f
	return c
}

// NewCatalog returns a catalog over s.
func NewCatalog(s store.Store) *Catalog {
	return &Catalog{s: s, now: time.Now}
}

func mapErr(err error) error {
	switch {
	case errors.Is(err, store.ErrNotFound):
		return ErrNotFound
	case errors.Is(err, store.ErrBadQuery):
		return errors.Join(ErrBadQuery, err)
	}
	return err
}

func query(p ListParams, facets ...string) store.Query {
	return store.Query{
		Filters: p.Filters, Text: search.Fold(p.Q), Facets: facets,
		Limit: p.Limit, After: p.After, Visibility: pub,
	}
}

// page converts a store page with conv into a List.
func page[T, V any](ctx context.Context, c *Catalog, sp store.Page[T], err error, conv func([]T) ([]V, error)) (List[V], error) {
	if err != nil {
		return List[V]{}, mapErr(err)
	}
	if err := withPictures(ctx, c, sp.Items); err != nil {
		return List[V]{}, err
	}
	items, err := conv(sp.Items)
	if err != nil {
		return List[V]{}, err
	}
	// A record without a type is no choice of a filter: it has no name (QA #226).
	for f, vs := range sp.Facets {
		sp.Facets[f] = slices.DeleteFunc(slices.Clone(vs), func(v store.FacetValue) bool { return v.Value == "" })
	}
	return List[V]{Items: items, Total: sp.Total, Facets: sp.Facets, Next: sp.Next}, nil
}

func same[T any](items []T) ([]T, error) { return items, nil }

func all[T any](ctx context.Context, c store.Collection[T], filters map[string]string) ([]T, error) {
	p, err := c.List(ctx, store.Query{Filters: filters, Visibility: pub})
	return p.Items, err
}

// --- shared expansion helpers ------------------------------------------------

func (c *Catalog) places(ctx context.Context) (map[string]store.PlaceNode, error) {
	items, err := c.s.PlaceTree(ctx, pub)
	if err != nil {
		return nil, err
	}
	m := make(map[string]store.PlaceNode, len(items))
	for _, p := range items {
		m[p.ID] = p
	}
	return m, nil
}

// chain returns the place and its visible ancestors, village first; a
// skipped level (no rayon) simply does not appear: "Kənd A, Göyçə".
func chain(places map[string]store.PlaceNode, id *string) []PlaceRef {
	out := []PlaceRef{}
	for seen := map[string]bool{}; id != nil && !seen[*id]; {
		seen[*id] = true
		p, ok := places[*id]
		if !ok {
			break
		}
		out = append(out, PlaceRef{Slug: p.Slug, Name: p.Name, Level: p.Level})
		id = p.ParentID
	}
	return out
}

func (c *Catalog) relations(ctx context.Context, from, to *domain.Ref, types ...domain.RelationType) ([]domain.Relation, error) {
	return c.s.Relations(ctx, store.RelationQuery{From: from, To: to, Types: types})
}

// relationsOfAll is relations for many items of one kind, by their id: those
// that start at them (from) or lead to them. The order within an item is the
// order of relations.
func (c *Catalog) relationsOfAll(ctx context.Context, kind domain.Kind, ids []string, from bool, types ...domain.RelationType) (map[string][]domain.Relation, error) {
	out := make(map[string][]domain.Relation, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	q := store.RelationQuery{ToAny: store.Refs{Kind: kind, IDs: ids}, Types: types}
	if from {
		q.FromAny, q.ToAny = q.ToAny, store.Refs{}
	}
	rels, err := c.s.Relations(ctx, q)
	if err != nil {
		return nil, err
	}
	for _, r := range rels {
		id := r.To.ID
		if from {
			id = r.From.ID
		}
		out[id] = append(out[id], r)
	}
	return out, nil
}

// visibleByID fetches the visible items at the other end of rels, by id.
func visibleByID[T any](ctx context.Context, c store.Collection[T], rels map[string][]domain.Relation, useFrom bool, id func(T) string) (map[string]T, error) {
	var ids []string
	seen := map[string]bool{}
	for _, list := range rels {
		for _, other := range idsOf(list, useFrom) {
			if !seen[other] {
				seen[other] = true
				ids = append(ids, other)
			}
		}
	}
	items, err := c.ByIDs(ctx, ids, pub)
	out := make(map[string]T, len(items))
	for _, x := range items {
		out[id(x)] = x
	}
	return out, err
}

func ashiqID(a domain.Ashiq) string { return a.ID }
func havaID(h domain.Hava) string   { return h.ID }

func idList[T any](items []T, id func(T) string) []string {
	out := make([]string, len(items))
	for i, x := range items {
		out[i] = id(x)
	}
	return out
}

func ref(k domain.Kind, id string) *domain.Ref { return &domain.Ref{Kind: k, ID: id} }

func ashiqRef(a domain.Ashiq) AshiqRef {
	return AshiqRef{Slug: a.Slug, DisplayName: a.DisplayName, Glyph: a.Glyph, SourceStatus: a.SourceStatus, IsSample: a.IsSample}
}

// linked lists the visible ashiqs at the given end of rels, keeping the
// relation type and status. sources (of ties to tunes, else nil) says what a
// tie rests on.
func linked(rels []domain.Relation, useFrom bool, byID map[string]domain.Ashiq, sources map[string]*LineageSource) []LinkedAshiq {
	out := []LinkedAshiq{}
	for i, id := range idsOf(rels, useFrom) {
		if a, ok := byID[id]; ok {
			l := LinkedAshiq{AshiqRef: ashiqRef(a), Relation: rels[i].Type, RelationStatus: rels[i].Status}
			if src := rels[i].SourceID; src != nil && sources[*src] != nil {
				l.Source, l.Page = sources[*src], rels[i].Page
			}
			out = append(out, l)
		}
	}
	return out
}

func (c *Catalog) sources(ctx context.Context, ids []string) ([]domain.Source, error) {
	return c.s.Sources().ByIDs(ctx, ids, pub)
}

func idsOf(rels []domain.Relation, useFrom bool) []string {
	out := make([]string, len(rels))
	for i, r := range rels {
		out[i] = r.To.ID
		if useFrom {
			out[i] = r.From.ID
		}
	}
	return out
}

func named(slug, title string) *NamedRef {
	if slug == "" {
		return nil
	}
	return &NamedRef{Slug: slug, Title: title}
}

// --- ashiqs ----------------------------------------------------------------------

var ashiqFacets = []string{store.FieldRole, store.FieldPeriod, store.FieldPlace, store.FieldGenre, store.FieldLetter}

// Ashiqs lists ashiqs; the letter facet gives the alphabet panel.
func (c *Catalog) Ashiqs(ctx context.Context, p ListParams) (List[AshiqCard], error) {
	places, err := c.places(ctx)
	if err != nil {
		return List[AshiqCard]{}, err
	}
	sp, err := c.s.Ashiqs().List(ctx, query(p, ashiqFacets...))
	return page(ctx, c, sp, err, func(items []domain.Ashiq) ([]AshiqCard, error) {
		return cards(items, places), nil
	})
}

func cards(items []domain.Ashiq, places map[string]store.PlaceNode) []AshiqCard {
	out := make([]AshiqCard, len(items))
	for i, a := range items {
		out[i] = AshiqCard{Ashiq: a, Places: chain(places, a.PlaceID)}
	}
	return out
}

// Ashiq returns the profile with links and tab counters.
func (c *Catalog) Ashiq(ctx context.Context, slug string) (AshiqDetail, error) {
	a, err := c.s.Ashiqs().BySlug(ctx, slug, pub)
	if err != nil {
		return AshiqDetail{}, mapErr(err)
	}
	if err := withPicture(ctx, c, &a); err != nil {
		return AshiqDetail{}, err
	}
	places, err := c.places(ctx)
	if err != nil {
		return AshiqDetail{}, err
	}
	me := ref(domain.KindAshiq, a.ID)
	d := AshiqDetail{AshiqCard: AshiqCard{Ashiq: a, Places: chain(places, a.PlaceID)}}
	if d.RichView, err = c.richView(ctx, a.Rich); err != nil {
		return AshiqDetail{}, err
	}

	from, err := c.relations(ctx, me, nil)
	if err != nil {
		return AshiqDetail{}, err
	}
	to, err := c.relations(ctx, nil, me)
	if err != nil {
		return AshiqDetail{}, err
	}
	teachers, students := ofType(to, domain.RelTeacherOf), ofType(from, domain.RelTeacherOf)
	familyTo, familyFrom := ofType(to, domain.RelFamilyOf), ofType(from, domain.RelFamilyOf)
	ids := slices.Concat(idsOf(teachers, true), idsOf(students, false), idsOf(familyTo, true), idsOf(familyFrom, false))
	people, err := c.s.Ashiqs().ByIDs(ctx, ids, pub)
	if err != nil {
		return AshiqDetail{}, err
	}
	byID := make(map[string]domain.Ashiq, len(people))
	for _, p := range people {
		byID[p.ID] = p
	}
	d.Teachers, d.Students = linked(teachers, true, byID, nil), linked(students, false, byID, nil)
	d.Family = append(linked(familyTo, true, byID, nil), linked(familyFrom, false, byID, nil)...)
	if d.Instruments, err = c.instruments(ctx, ofType(from, domain.RelPlays, domain.RelPlayedOn)); err != nil {
		return AshiqDetail{}, err
	}

	poems, err := c.s.Poems().ByIDs(ctx, idsOf(ofType(from, domain.RelAuthorOf), false), pub)
	if err != nil {
		return AshiqDetail{}, err
	}
	havas, err := c.linkedHavas(ctx, ofType(from, domain.AshiqHavaTypes...))
	if err != nil {
		return AshiqDetail{}, err
	}
	about := ofType(to, domain.RelAbout)
	media, err := c.s.Media().ByIDs(ctx, mediaOf(ofType(from, domain.RelParticipant), about), pub)
	if err != nil {
		return AshiqDetail{}, err
	}
	pubs, err := c.s.Publications().ByIDs(ctx, distinct(idsOf(about, true), idsOf(ofType(from, domain.RelAuthorOf), false)), pub)
	if err != nil {
		return AshiqDetail{}, err
	}
	srcs, err := c.sources(ctx, a.SourceIDs)
	if err != nil {
		return AshiqDetail{}, err
	}
	d.Counts = AshiqCounts{
		Poems: len(poems), Havas: len(havas), Media: len(media), Publications: len(pubs),
		Sources: len(srcs), Links: len(d.Teachers) + len(d.Students) + len(d.Family),
	}
	return d, nil
}

// ofType keeps the relations of the given types, in their order.
func ofType(rels []domain.Relation, types ...domain.RelationType) []domain.Relation {
	var out []domain.Relation
	for _, r := range rels {
		if slices.Contains(types, r.Type) {
			out = append(out, r)
		}
	}
	return out
}

// mediaOf lists the recordings somebody takes part in, then the ones about
// them, each once.
// distinct joins two lists of ids.
func distinct(a, b []string) []string {
	ids := slices.Concat(a, b)
	slices.Sort(ids)
	return slices.Compact(ids)
}

func mediaOf(participant, about []domain.Relation) []string {
	ids := idsOf(participant, false)
	for _, r := range about {
		if r.From.Kind == domain.KindMedia && !slices.Contains(ids, r.From.ID) {
			ids = append(ids, r.From.ID)
		}
	}
	return ids
}

func (c *Catalog) instrumentsOf(ctx context.Context, from *domain.Ref) ([]NamedRef, error) {
	rels, err := c.relations(ctx, from, nil, domain.RelPlays, domain.RelPlayedOn)
	if err != nil {
		return nil, err
	}
	return c.instruments(ctx, rels)
}

func (c *Catalog) instruments(ctx context.Context, rels []domain.Relation) ([]NamedRef, error) {
	items, err := c.s.Instruments().ByIDs(ctx, idsOf(rels, false), pub)
	out := make([]NamedRef, len(items))
	for i, x := range items {
		out[i] = NamedRef{Slug: x.Slug, Title: x.Name}
	}
	return out, err
}

func (c *Catalog) ashiqOf(ctx context.Context, slug string) (*domain.Ref, error) {
	a, err := c.s.Ashiqs().BySlug(ctx, slug, pub)
	if err != nil {
		return nil, mapErr(err)
	}
	return ref(domain.KindAshiq, a.ID), nil
}

// AshiqPoems lists the poems the ashiq authored.
func (c *Catalog) AshiqPoems(ctx context.Context, slug string) ([]PoemCard, error) {
	me, err := c.ashiqOf(ctx, slug)
	if err != nil {
		return nil, err
	}
	rels, err := c.relations(ctx, me, nil, domain.RelAuthorOf)
	if err != nil {
		return nil, err
	}
	poems, err := c.s.Poems().ByIDs(ctx, idsOf(rels, false), pub)
	if err != nil {
		return nil, err
	}
	return c.poemCards(ctx, poems)
}

// AshiqHavas lists the ashiq's havas with the type of each link: created,
// performed and attributed stay distinct.
func (c *Catalog) AshiqHavas(ctx context.Context, slug string) ([]LinkedHava, error) {
	me, err := c.ashiqOf(ctx, slug)
	if err != nil {
		return nil, err
	}
	rels, err := c.tuneTies(ctx, me, nil)
	if err != nil {
		return nil, err
	}
	return c.linkedHavas(ctx, rels)
}

func (c *Catalog) linkedHavas(ctx context.Context, rels []domain.Relation) ([]LinkedHava, error) {
	havas, err := c.s.Havas().ByIDs(ctx, idsOf(rels, false), pub)
	if err != nil {
		return nil, err
	}
	byID := map[string]domain.Hava{}
	for _, h := range havas {
		byID[h.ID] = h
	}
	sources, err := c.sourcesOf(ctx, rels)
	if err != nil {
		return nil, err
	}
	out := []LinkedHava{}
	for _, r := range rels {
		if h, ok := byID[r.To.ID]; ok {
			out = append(out, LinkedHava{Hava: h, Relation: r.Type, RelationStatus: r.Status, Source: sources[*r.SourceID], Page: r.Page})
		}
	}
	return out, nil
}

// AshiqMedia lists the recordings the ashiq takes part in and those about
// the ashiq (a documentary, a broadcast).
func (c *Catalog) AshiqMedia(ctx context.Context, slug string) ([]MediaCard, error) {
	me, err := c.ashiqOf(ctx, slug)
	if err != nil {
		return nil, err
	}
	rels, err := c.relations(ctx, me, nil, domain.RelParticipant)
	if err != nil {
		return nil, err
	}
	about, err := c.relations(ctx, nil, me, domain.RelAbout)
	if err != nil {
		return nil, err
	}
	items, err := c.s.Media().ByIDs(ctx, mediaOf(rels, about), pub)
	if err != nil {
		return nil, err
	}
	return c.mediaCards(ctx, items)
}

// AshiqPublications lists the ashiq's own publications, then those about
// the ashiq.
func (c *Catalog) AshiqPublications(ctx context.Context, slug string) ([]LinkedPublication, error) {
	me, err := c.ashiqOf(ctx, slug)
	if err != nil {
		return nil, err
	}
	own, err := c.relations(ctx, me, nil, domain.RelAuthorOf)
	if err != nil {
		return nil, err
	}
	about, err := c.relations(ctx, nil, me, domain.RelAbout)
	if err != nil {
		return nil, err
	}
	out := []LinkedPublication{}
	seen := map[string]bool{}
	for _, part := range []struct {
		rel domain.RelationType
		ids []string
	}{{domain.RelAuthorOf, idsOf(own, false)}, {domain.RelAbout, idsOf(about, true)}} {
		items, err := c.publicationsByID(ctx, part.ids)
		if err != nil {
			return nil, err
		}
		for _, p := range items {
			if !seen[p.ID] {
				seen[p.ID] = true
				out = append(out, LinkedPublication{Publication: p, Relation: part.rel})
			}
		}
	}
	return out, nil
}

func (c *Catalog) publicationsAbout(ctx context.Context, target *domain.Ref) ([]domain.Publication, error) {
	rels, err := c.relations(ctx, nil, target, domain.RelAbout)
	if err != nil {
		return nil, err
	}
	return c.publicationsByID(ctx, idsOf(rels, true))
}

func (c *Catalog) publicationsByID(ctx context.Context, ids []string) ([]domain.Publication, error) {
	items, err := c.s.Publications().ByIDs(ctx, ids, pub)
	if err != nil {
		return nil, err
	}
	return items, withPictures(ctx, c, items)
}

// AshiqSources lists the sources of the ashiq's record.
func (c *Catalog) AshiqSources(ctx context.Context, slug string) ([]domain.Source, error) {
	a, err := c.s.Ashiqs().BySlug(ctx, slug, pub)
	if err != nil {
		return nil, mapErr(err)
	}
	return c.sources(ctx, a.SourceIDs)
}

// sourcesOf are the visible sources of relations, by id.
func (c *Catalog) sourcesOf(ctx context.Context, rels []domain.Relation) (map[string]*LineageSource, error) {
	var ids []string
	for _, r := range rels {
		if r.SourceID != nil {
			ids = append(ids, *r.SourceID)
		}
	}
	list, err := c.sources(ctx, ids)
	if err != nil {
		return nil, err
	}
	out := map[string]*LineageSource{}
	for _, s := range list {
		out[s.ID] = &LineageSource{Title: s.Title, Citation: s.Citation, URL: s.URL}
	}
	return out, nil
}

// tuneTies are the relations between ashiqs and havas that name a source.
func (c *Catalog) tuneTies(ctx context.Context, from, to *domain.Ref) ([]domain.Relation, error) {
	rels, err := c.relations(ctx, from, to, domain.AshiqHavaTypes...)
	return slices.DeleteFunc(rels, domain.Relation.Unsourced), err
}

// Lineage returns all visible ashiqs and the teacher/family links between them.
func (c *Catalog) Lineage(ctx context.Context) (Lineage, error) {
	places, err := c.places(ctx)
	if err != nil {
		return Lineage{}, err
	}
	ashiqs, err := all(ctx, c.s.Ashiqs(), nil)
	if err != nil {
		return Lineage{}, err
	}
	slugByID := map[string]string{}
	for _, a := range ashiqs {
		slugByID[a.ID] = a.Slug
	}
	rels, err := c.relations(ctx, nil, nil, domain.RelTeacherOf, domain.RelFamilyOf, domain.RelPeerOf)
	if err != nil {
		return Lineage{}, err
	}
	sources, err := c.sourcesOf(ctx, rels)
	if err != nil {
		return Lineage{}, err
	}
	l := Lineage{Nodes: cards(ashiqs, places), Edges: []LineageEdge{}, Pins: map[string]float64{}}
	for _, r := range rels {
		from, ok1 := slugByID[r.From.ID]
		to, ok2 := slugByID[r.To.ID]
		if ok1 && ok2 {
			e := LineageEdge{From: from, To: to, Type: r.Type, Status: r.Status, Page: r.Page, Years: r.Years}
			if r.SourceID != nil {
				e.Source = sources[*r.SourceID]
			}
			l.Edges = append(l.Edges, e)
		}
	}
	return l, nil
}

// --- havas -----------------------------------------------------------------------

var havaFacets = []string{store.FieldGroup, store.FieldFeature, store.FieldPerformer}

// Havas lists havas with their linked ashiqs.
func (c *Catalog) Havas(ctx context.Context, p ListParams) (List[HavaCard], error) {
	sp, err := c.s.Havas().List(ctx, query(p, havaFacets...))
	return page(ctx, c, sp, err, func(items []domain.Hava) ([]HavaCard, error) { return c.havaCards(ctx, items) })
}

func (c *Catalog) havaCards(ctx context.Context, items []domain.Hava) ([]HavaCard, error) {
	rels, err := c.relationsOfAll(ctx, domain.KindHava, idList(items, havaID), false, domain.AshiqHavaTypes...)
	if err != nil {
		return nil, err
	}
	var ties []domain.Relation
	for id := range rels {
		rels[id] = slices.DeleteFunc(rels[id], domain.Relation.Unsourced)
		ties = append(ties, rels[id]...)
	}
	sources, err := c.sourcesOf(ctx, ties)
	if err != nil {
		return nil, err
	}
	ashiqs, err := visibleByID(ctx, c.s.Ashiqs(), rels, true, ashiqID)
	if err != nil {
		return nil, err
	}
	out := make([]HavaCard, len(items))
	for i, h := range items {
		out[i] = HavaCard{Hava: h, Ashiqs: linked(rels[h.ID], true, ashiqs, sources)}
	}
	return out, nil
}

// Hava returns the hava passport.
func (c *Catalog) Hava(ctx context.Context, slug string) (HavaDetail, error) {
	h, err := c.s.Havas().BySlug(ctx, slug, pub)
	if err != nil {
		return HavaDetail{}, mapErr(err)
	}
	if err := withPicture(ctx, c, &h); err != nil {
		return HavaDetail{}, err
	}
	cs, err := c.havaCards(ctx, []domain.Hava{h})
	if err != nil {
		return HavaDetail{}, err
	}
	d := HavaDetail{HavaCard: cs[0]}
	if d.RichView, err = c.richView(ctx, cs[0].Rich); err != nil {
		return HavaDetail{}, err
	}
	me := ref(domain.KindHava, h.ID)
	if d.Instruments, err = c.instrumentsOf(ctx, me); err != nil {
		return HavaDetail{}, err
	}
	prev, next, err := c.s.Havas().Neighbours(ctx, slug, pub)
	if err != nil {
		return HavaDetail{}, mapErr(err)
	}
	if prev.Slug != "" {
		d.Prev, d.Next = &HavaRef{Slug: prev.Slug, Name: prev.Name}, &HavaRef{Slug: next.Slug, Name: next.Name}
	}
	to, err := c.relations(ctx, nil, me, domain.RelRecordingOf, domain.RelAbout)
	if err != nil {
		return HavaDetail{}, err
	}
	rec, err := c.s.Media().ByIDs(ctx, idsOf(ofType(to, domain.RelRecordingOf), true), pub)
	if err != nil {
		return HavaDetail{}, err
	}
	nots, err := all(ctx, c.s.Notations(), map[string]string{store.FieldHava: h.Slug})
	if err != nil {
		return HavaDetail{}, err
	}
	poems, err := all(ctx, c.s.Poems(), map[string]string{store.FieldHava: h.Slug})
	if err != nil {
		return HavaDetail{}, err
	}
	pubs, err := c.s.Publications().ByIDs(ctx, idsOf(ofType(to, domain.RelAbout), true), pub)
	if err != nil {
		return HavaDetail{}, err
	}
	srcs, err := c.havaSources(ctx, h, me)
	if err != nil {
		return HavaDetail{}, err
	}
	d.Counts = HavaCounts{Recordings: len(rec), Notations: len(nots), Poems: len(poems), Publications: len(pubs), Sources: len(srcs)}
	return d, nil
}

func (c *Catalog) havaRef(ctx context.Context, slug string) (domain.Hava, *domain.Ref, error) {
	h, err := c.s.Havas().BySlug(ctx, slug, pub)
	if err != nil {
		return h, nil, mapErr(err)
	}
	return h, ref(domain.KindHava, h.ID), nil
}

// HavaRecordings lists performances (audio and video) of the hava.
func (c *Catalog) HavaRecordings(ctx context.Context, slug string) ([]MediaCard, error) {
	_, me, err := c.havaRef(ctx, slug)
	if err != nil {
		return nil, err
	}
	rels, err := c.relations(ctx, nil, me, domain.RelRecordingOf)
	if err != nil {
		return nil, err
	}
	items, err := c.s.Media().ByIDs(ctx, idsOf(rels, true), pub)
	if err != nil {
		return nil, err
	}
	return c.mediaCards(ctx, items)
}

// HavaNotations lists the scores of the hava.
func (c *Catalog) HavaNotations(ctx context.Context, slug string) ([]NotationCard, error) {
	h, _, err := c.havaRef(ctx, slug)
	if err != nil {
		return nil, err
	}
	items, err := all(ctx, c.s.Notations(), map[string]string{store.FieldHava: h.Slug})
	if err != nil {
		return nil, err
	}
	return c.notationCards(ctx, items)
}

// HavaPoems lists poems sung to the hava.
func (c *Catalog) HavaPoems(ctx context.Context, slug string) ([]PoemCard, error) {
	h, _, err := c.havaRef(ctx, slug)
	if err != nil {
		return nil, err
	}
	items, err := all(ctx, c.s.Poems(), map[string]string{store.FieldHava: h.Slug})
	if err != nil {
		return nil, err
	}
	return c.poemCards(ctx, items)
}

// HavaPublications lists publications about the hava.
func (c *Catalog) HavaPublications(ctx context.Context, slug string) ([]domain.Publication, error) {
	_, me, err := c.havaRef(ctx, slug)
	if err != nil {
		return nil, err
	}
	return c.publicationsAbout(ctx, me)
}

// havaSources: what the record itself and its ties to ashiqs rest on.
func (c *Catalog) havaSources(ctx context.Context, h domain.Hava, me *domain.Ref) ([]domain.Source, error) {
	ties, err := c.tuneTies(ctx, nil, me)
	if err != nil {
		return nil, err
	}
	ids := slices.Clone(h.SourceIDs)
	for _, r := range ties {
		if !slices.Contains(ids, *r.SourceID) {
			ids = append(ids, *r.SourceID)
		}
	}
	return c.sources(ctx, ids)
}

// HavaSources lists the sources of the hava.
func (c *Catalog) HavaSources(ctx context.Context, slug string) ([]domain.Source, error) {
	h, me, err := c.havaRef(ctx, slug)
	if err != nil {
		return nil, err
	}
	return c.havaSources(ctx, h, me)
}

// --- poems -----------------------------------------------------------------------

var poemFacets = []string{store.FieldGenre, store.FieldTopic, store.FieldAuthor, store.FieldHava}

// Poems lists poems.
func (c *Catalog) Poems(ctx context.Context, p ListParams) (List[PoemCard], error) {
	sp, err := c.s.Poems().List(ctx, query(p, poemFacets...))
	return page(ctx, c, sp, err, func(items []domain.Poem) ([]PoemCard, error) { return c.poemCards(ctx, items) })
}

func (c *Catalog) poemCards(ctx context.Context, items []domain.Poem) ([]PoemCard, error) {
	ids := idList(items, func(p domain.Poem) string { return p.ID })
	authors, err := c.relationsOfAll(ctx, domain.KindPoem, ids, false, domain.RelAuthorOf)
	if err != nil {
		return nil, err
	}
	tunes, err := c.relationsOfAll(ctx, domain.KindPoem, ids, true, domain.RelSungTo)
	if err != nil {
		return nil, err
	}
	ashiqs, err := visibleByID(ctx, c.s.Ashiqs(), authors, true, ashiqID)
	if err != nil {
		return nil, err
	}
	havas, err := visibleByID(ctx, c.s.Havas(), tunes, false, havaID)
	if err != nil {
		return nil, err
	}
	out := make([]PoemCard, len(items))
	for i, p := range items {
		out[i] = PoemCard{Poem: p}
		// The first visible one of each.
		for _, r := range authors[p.ID] {
			if a, ok := ashiqs[r.From.ID]; ok {
				author := ashiqRef(a)
				out[i].Author = &author
				break
			}
		}
		for _, r := range tunes[p.ID] {
			if h, ok := havas[r.To.ID]; ok {
				out[i].Hava = &HavaRef{Slug: h.Slug, Name: h.Name}
				break
			}
		}
	}
	return out, nil
}

// Poem returns one poem with its text layers.
func (c *Catalog) Poem(ctx context.Context, slug string) (PoemCard, error) {
	p, err := c.s.Poems().BySlug(ctx, slug, pub)
	if err != nil {
		return PoemCard{}, mapErr(err)
	}
	cs, err := c.poemCards(ctx, []domain.Poem{p})
	if err != nil {
		return PoemCard{}, err
	}
	return cs[0], nil
}

// --- library -----------------------------------------------------------------------

var publicationFacets = []string{store.FieldGroup, store.FieldType, store.FieldField, store.FieldRights}

// Publications lists the library.
func (c *Catalog) Publications(ctx context.Context, p ListParams) (List[domain.Publication], error) {
	sp, err := c.s.Publications().List(ctx, query(p, publicationFacets...))
	return page(ctx, c, sp, err, same[domain.Publication])
}

// Publication returns one library record.
func (c *Catalog) Publication(ctx context.Context, slug string) (PublicationDetail, error) {
	p, err := c.s.Publications().BySlug(ctx, slug, pub)
	if err != nil {
		return PublicationDetail{}, mapErr(err)
	}
	if err := withPicture(ctx, c, &p); err != nil {
		return PublicationDetail{}, err
	}
	rels, err := c.relations(ctx, ref(domain.KindPublication, p.ID), nil, domain.RelAbout)
	if err != nil {
		return PublicationDetail{}, err
	}
	about, ids := []domain.Ref{}, []string{}
	for _, r := range rels {
		about = append(about, r.To)
		if r.To.Kind == domain.KindAshiq {
			ids = append(ids, r.To.ID)
		}
	}
	people, err := c.s.Ashiqs().ByIDs(ctx, ids, pub)
	if err != nil {
		return PublicationDetail{}, err
	}
	ashiqs := make([]AshiqRef, len(people))
	for i, a := range people {
		ashiqs[i] = ashiqRef(a)
	}
	by, err := c.relations(ctx, nil, ref(domain.KindPublication, p.ID), domain.RelAuthorOf)
	if err != nil {
		return PublicationDetail{}, err
	}
	authors, err := c.s.Ashiqs().ByIDs(ctx, idsOf(by, true), pub)
	if err != nil {
		return PublicationDetail{}, err
	}
	written := make([]AshiqRef, len(authors))
	for i, a := range authors {
		written[i] = ashiqRef(a)
	}
	srcs, err := c.sources(ctx, p.SourceIDs)
	if err != nil {
		return PublicationDetail{}, err
	}
	rich, err := c.richView(ctx, p.Rich)
	return PublicationDetail{Publication: p, About: about, Ashiqs: ashiqs, AuthorAshiqs: written, Sources: srcs, RichView: rich}, err
}

// --- media and notations -----------------------------------------------------

var mediaFacets = []string{store.FieldType, store.FieldKind}

// Media lists media assets.
func (c *Catalog) Media(ctx context.Context, p ListParams) (List[MediaCard], error) {
	sp, err := c.s.Media().List(ctx, query(p, mediaFacets...))
	return page(ctx, c, sp, err, func(items []domain.MediaAsset) ([]MediaCard, error) { return c.mediaCards(ctx, items) })
}

func (c *Catalog) mediaCards(ctx context.Context, items []domain.MediaAsset) ([]MediaCard, error) {
	ids := idList(items, func(m domain.MediaAsset) string { return m.ID })
	people, err := c.relationsOfAll(ctx, domain.KindMedia, ids, false, domain.RelParticipant)
	if err != nil {
		return nil, err
	}
	tunes, err := c.relationsOfAll(ctx, domain.KindMedia, ids, true, domain.RelRecordingOf)
	if err != nil {
		return nil, err
	}
	ashiqs, err := visibleByID(ctx, c.s.Ashiqs(), people, true, ashiqID)
	if err != nil {
		return nil, err
	}
	havas, err := visibleByID(ctx, c.s.Havas(), tunes, false, havaID)
	if err != nil {
		return nil, err
	}
	out := make([]MediaCard, len(items))
	for i, m := range items {
		// YouTube only for open material and only while the video is
		// available (EM 2026-12-22).
		if m.YouTube != nil && (m.Rights != domain.RightsOpen || m.YouTube.Unavailable) {
			m.YouTube = nil
		}
		out[i] = MediaCard{MediaAsset: m, Ashiqs: []AshiqRef{}, Havas: []HavaRef{}}
		for _, r := range people[m.ID] {
			if a, ok := ashiqs[r.From.ID]; ok {
				out[i].Ashiqs = append(out[i].Ashiqs, ashiqRef(a))
			}
		}
		for _, r := range tunes[m.ID] {
			if h, ok := havas[r.To.ID]; ok {
				out[i].Havas = append(out[i].Havas, HavaRef{Slug: h.Slug, Name: h.Name})
			}
		}
	}
	if c.files != nil && len(items) > 0 {
		files, err := c.files(ctx, items)
		if err != nil {
			return nil, err
		}
		for i := range out {
			out[i].Files = files[out[i].ID]
		}
	}
	return out, nil
}

// MediaItem returns one media record.
func (c *Catalog) MediaItem(ctx context.Context, slug string) (MediaCard, error) {
	m, err := c.s.Media().BySlug(ctx, slug, pub)
	if err != nil {
		return MediaCard{}, mapErr(err)
	}
	cs, err := c.mediaCards(ctx, []domain.MediaAsset{m})
	if err != nil {
		return MediaCard{}, err
	}
	return cs[0], nil
}

// Notations lists scores.
func (c *Catalog) Notations(ctx context.Context, p ListParams) (List[NotationCard], error) {
	sp, err := c.s.Notations().List(ctx, query(p, store.FieldHava))
	return page(ctx, c, sp, err, func(items []domain.Notation) ([]NotationCard, error) { return c.notationCards(ctx, items) })
}

func (c *Catalog) notationCards(ctx context.Context, items []domain.Notation) ([]NotationCard, error) {
	hs, err := c.s.Havas().ByIDs(ctx, idList(items, func(n domain.Notation) string { return n.HavaID }), pub)
	if err != nil {
		return nil, err
	}
	havas := make(map[string]HavaRef, len(hs))
	for _, h := range hs {
		havas[h.ID] = HavaRef{Slug: h.Slug, Name: h.Name}
	}
	out := make([]NotationCard, len(items))
	for i, n := range items {
		out[i] = NotationCard{Notation: n}
		if h, ok := havas[n.HavaID]; ok {
			out[i].Hava = &h
		}
	}
	return out, nil
}

// --- places --------------------------------------------------------------------

// Places lists places with their chains (map data).
func (c *Catalog) Places(ctx context.Context, p ListParams) (List[PlaceCard], error) {
	places, err := c.places(ctx)
	if err != nil {
		return List[PlaceCard]{}, err
	}
	sp, err := c.s.Places().List(ctx, query(p, store.FieldLevel, store.FieldParent))
	return page(ctx, c, sp, err, func(items []domain.Place) ([]PlaceCard, error) {
		out := make([]PlaceCard, len(items))
		for i, x := range items {
			out[i] = PlaceCard{Place: x, Chain: chain(places, &items[i].ID)}
		}
		return out, nil
	})
}

// Place returns a place with children, ashiqs and sources.
func (c *Catalog) Place(ctx context.Context, slug string) (PlaceDetail, error) {
	p, err := c.s.Places().BySlug(ctx, slug, pub)
	if err != nil {
		return PlaceDetail{}, mapErr(err)
	}
	if err := withPicture(ctx, c, &p); err != nil {
		return PlaceDetail{}, err
	}
	places, err := c.places(ctx)
	if err != nil {
		return PlaceDetail{}, err
	}
	d := PlaceDetail{PlaceCard: PlaceCard{Place: p, Chain: chain(places, &p.ID)}, Children: []PlaceRef{}}
	children, err := all(ctx, c.s.Places(), map[string]string{store.FieldParent: p.Slug})
	if err != nil {
		return PlaceDetail{}, err
	}
	for _, ch := range children {
		d.Children = append(d.Children, PlaceRef{Slug: ch.Slug, Name: ch.Name, Level: ch.Level})
	}
	ashiqs, err := all(ctx, c.s.Ashiqs(), map[string]string{store.FieldPlace: p.Slug})
	if err != nil {
		return PlaceDetail{}, err
	}
	if err := withPictures(ctx, c, ashiqs); err != nil {
		return PlaceDetail{}, err
	}
	d.Ashiqs = cards(ashiqs, places)
	d.Sources, err = c.sources(ctx, p.SourceIDs)
	return d, err
}

// --- archive, lessons, news, pages, sources, glossary, instruments --------------

// Archive lists archive records.
func (c *Catalog) Archive(ctx context.Context, p ListParams) (List[domain.ArchiveItem], error) {
	sp, err := c.s.Archive().List(ctx, query(p, store.FieldType))
	return page(ctx, c, sp, err, same[domain.ArchiveItem])
}

// ArchiveItem returns one archive record with prev/next.
func (c *Catalog) ArchiveItem(ctx context.Context, slug string) (ArchiveDetail, error) {
	a, err := c.s.Archive().BySlug(ctx, slug, pub)
	if err != nil {
		return ArchiveDetail{}, mapErr(err)
	}
	if err := withPicture(ctx, c, &a); err != nil {
		return ArchiveDetail{}, err
	}
	prev, next, err := c.s.Archive().Neighbours(ctx, slug, pub)
	if err != nil {
		return ArchiveDetail{}, mapErr(err)
	}
	rich, err := c.richView(ctx, a.Rich)
	return ArchiveDetail{ArchiveItem: a, Prev: named(prev.Slug, prev.Title), Next: named(next.Slug, next.Title), RichView: rich}, err
}

// Lessons lists lessons.
func (c *Catalog) Lessons(ctx context.Context, p ListParams) (List[domain.Lesson], error) {
	sp, err := c.s.Lessons().List(ctx, query(p, store.FieldCategory))
	return page(ctx, c, sp, err, same[domain.Lesson])
}

// Lesson returns one lesson.
func (c *Catalog) Lesson(ctx context.Context, slug string) (domain.Lesson, error) {
	l, err := c.s.Lessons().BySlug(ctx, slug, pub)
	return l, mapErr(err)
}

// News lists news, newest first.
func (c *Catalog) News(ctx context.Context, p ListParams) (List[domain.News], error) {
	sp, err := c.s.News().List(ctx, query(p, store.FieldCategory))
	return page(ctx, c, sp, err, same[domain.News])
}

// otherNewsCount is how many other news items a news page shows.
const otherNewsCount = 3

// NewsItem returns one news item with prev/next and other news.
func (c *Catalog) NewsItem(ctx context.Context, slug string) (NewsDetail, error) {
	n, err := c.s.News().BySlug(ctx, slug, pub)
	if err != nil {
		return NewsDetail{}, mapErr(err)
	}
	if err := withPicture(ctx, c, &n); err != nil {
		return NewsDetail{}, err
	}
	prev, next, err := c.s.News().Neighbours(ctx, slug, pub)
	if err != nil {
		return NewsDetail{}, mapErr(err)
	}
	latest, err := c.s.News().List(ctx, store.Query{Limit: otherNewsCount + 1, Visibility: pub})
	if err != nil {
		return NewsDetail{}, err
	}
	other := slices.DeleteFunc(latest.Items, func(x domain.News) bool { return x.ID == n.ID })
	if len(other) > otherNewsCount {
		other = other[:otherNewsCount]
	}
	rich, err := c.richView(ctx, n.Rich)
	if err != nil {
		return NewsDetail{}, err
	}
	return NewsDetail{News: n, Prev: named(prev.Slug, prev.Title), Next: named(next.Slug, next.Title), Other: other, RichView: rich}, nil
}

// Page returns a content page.
func (c *Catalog) Page(ctx context.Context, slug string) (PageDetail, error) {
	p, err := c.s.Pages().BySlug(ctx, slug, pub)
	if err != nil {
		return PageDetail{}, mapErr(err)
	}
	if err := withPicture(ctx, c, &p); err != nil {
		return PageDetail{}, err
	}
	rich, err := c.richView(ctx, p.Rich)
	return PageDetail{Page: p, RichView: rich}, err
}

// Source returns a source record.
func (c *Catalog) Source(ctx context.Context, id string) (domain.Source, error) {
	s, err := c.s.Sources().BySlug(ctx, id, pub)
	return s, mapErr(err)
}

// Glossary lists dictionary terms.
func (c *Catalog) Glossary(ctx context.Context, p ListParams) (List[domain.GlossaryTerm], error) {
	sp, err := c.s.Glossary().List(ctx, query(p, store.FieldLetter))
	return page(ctx, c, sp, err, same[domain.GlossaryTerm])
}

// Images lists the licensed Wikimedia pictures.
func (c *Catalog) Images(ctx context.Context, p ListParams) (List[domain.Image], error) {
	sp, err := c.s.Images().List(ctx, query(p))
	return page(ctx, c, sp, err, same[domain.Image])
}

// Instruments lists the instrument catalogue.
func (c *Catalog) Instruments(ctx context.Context, p ListParams) (List[domain.Instrument], error) {
	sp, err := c.s.Instruments().List(ctx, query(p))
	return page(ctx, c, sp, err, same[domain.Instrument])
}

// Instrument returns an instrument with the ashiqs who play it, the tunes and
// the recordings played on it, and its sources.
func (c *Catalog) Instrument(ctx context.Context, slug string) (InstrumentDetail, error) {
	i, err := c.s.Instruments().BySlug(ctx, slug, pub)
	if err != nil {
		return InstrumentDetail{}, mapErr(err)
	}
	if err := withPicture(ctx, c, &i); err != nil {
		return InstrumentDetail{}, err
	}
	d := InstrumentDetail{Instrument: i}
	if d.RichView, err = c.richView(ctx, i.Rich); err != nil {
		return d, err
	}
	rels, err := c.relations(ctx, nil, ref(domain.KindInstrument, i.ID), domain.RelPlays, domain.RelPlayedOn)
	if err != nil {
		return d, err
	}
	from := map[domain.Kind][]string{}
	for _, r := range rels {
		from[r.From.Kind] = append(from[r.From.Kind], r.From.ID)
	}
	places, err := c.places(ctx)
	if err != nil {
		return d, err
	}
	ashiqs, err := c.s.Ashiqs().ByIDs(ctx, from[domain.KindAshiq], pub)
	if err != nil {
		return d, err
	}
	d.Ashiqs = cards(ashiqs, places)
	havas, err := c.s.Havas().ByIDs(ctx, from[domain.KindHava], pub)
	if err != nil {
		return d, err
	}
	if d.Havas, err = c.havaCards(ctx, havas); err != nil {
		return d, err
	}
	media, err := c.s.Media().ByIDs(ctx, from[domain.KindMedia], pub)
	if err != nil {
		return d, err
	}
	if d.Media, err = c.mediaCards(ctx, media); err != nil {
		return d, err
	}
	d.Sources, err = c.sources(ctx, i.SourceIDs)
	return d, err
}
