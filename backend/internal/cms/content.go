package cms

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"reflect"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
)

// EditableKinds are the content kinds the CMS edits.
var EditableKinds = []domain.Kind{
	domain.KindAshiq, domain.KindHava, domain.KindPoem, domain.KindPublication, domain.KindMedia,
	domain.KindNotation, domain.KindPlace, domain.KindSource, domain.KindNews, domain.KindLesson,
	domain.KindArchive, domain.KindPage, domain.KindInstrument, domain.KindGlossary,
}

// EditorialDoc is the editorial envelope as the CMS edits it.
type EditorialDoc struct {
	SourceStatus domain.SourceStatus `json:"sourceStatus"`
	Rights       domain.Rights       `json:"rights"`
	EditorNote   *string             `json:"editorNote"`
	SourceIDs    []string            `json:"sourceIds"`
	IsSample     bool                `json:"isSample"`
	// Unknown names the dates marked «naməlum» (UnknownFields).
	Unknown []string `json:"unknown,omitempty"`
}

// ItemDoc is one item for the editor: the typed fields as JSON plus the
// editorial envelope and the item's relations.
type ItemDoc struct {
	Kind      domain.Kind     `json:"kind"`
	ID        string          `json:"id"`
	Workflow  domain.Workflow `json:"workflow"`
	UpdatedAt time.Time       `json:"updatedAt"`
	// Rev is the number of this state. A save from an older one is refused
	// (ErrStale); 0 = save without the check.
	Rev       int64             `json:"rev,omitempty"`
	Editorial EditorialDoc      `json:"editorial"`
	Fields    json.RawMessage   `json:"fields"`
	Relations []domain.Relation `json:"relations"`
	// SEO overrides of the item's page; nil = none (or not sent: unchanged).
	SEO *SEO `json:"seo,omitempty"`
	// Work travels with the item (trash and back); a save does not change it.
	Work *Work `json:"work,omitempty"`
	// HasFile: a media item with a processed upload.
	HasFile bool `json:"-"`
	// Readiness is filled for the editor, never sent back.
	Readiness *Readiness `json:"readiness,omitempty"`
	// NextStates is filled for the requesting editor.
	NextStates []domain.Workflow `json:"nextStates"`
}

// Content is the CMS storage of content items.
type Content interface {
	List(ctx context.Context, p ListParams) (ItemPage, error)
	// PublishedSince counts the published items that became so since then.
	PublishedSince(ctx context.Context, at time.Time) (int, error)
	// Search returns at most limit items whose names hold every word of the
	// folded query, the best candidates first.
	Search(ctx context.Context, folded string, kinds []domain.Kind, limit int) ([]ItemSummary, error)
	Get(ctx context.Context, kind domain.Kind, id string) (ItemDoc, error) // ErrNotFound
	// Save validates the typed fields (decoded into the domain type) and
	// writes the item with its derived index; create fails on a taken id or
	// slug with ErrConflict.
	Save(ctx context.Context, doc ItemDoc, create bool) error
	// Check is Save that writes nothing: the same errors.
	Check(ctx context.Context, doc ItemDoc, create bool) error
	SetWorkflow(ctx context.Context, kind domain.Kind, id string, wf domain.Workflow, at time.Time) error
	Delete(ctx context.Context, kind domain.Kind, id string) error
	// SetRelations replaces the relations that start at from.
	SetRelations(ctx context.Context, from domain.Ref, rels []domain.Relation) error
	// SetIncoming replaces the relations that end at to and start at
	// another item. Every item whose relations change gets a new rev, so an
	// editor who has it open does not undo the change.
	SetIncoming(ctx context.Context, to domain.Ref, rels []domain.Relation) error
	// Titles of items, for refs shown by name; a missing item has none.
	Titles(ctx context.Context, refs []domain.Ref) (map[domain.Ref]string, error)
	// Work is zero for an item nobody took yet. PutWork replaces it.
	Work(ctx context.Context, kind domain.Kind, id string) (Work, error)
	PutWork(ctx context.Context, kind domain.Kind, id string, w Work) error
	Tags(ctx context.Context) ([]string, error)
	Exists(ctx context.Context, refs []domain.Ref) (map[domain.Ref]bool, error)
	Featured(ctx context.Context) (domain.Featured, error)
	SetFeatured(ctx context.Context, f domain.Featured) error
	// FollowPublicationRights gives the PDF of a publication ("" = of all)
	// the publication's rights and returns what was changed.
	FollowPublicationRights(ctx context.Context, publicationID string) ([]RightsChange, error)
	AshiqWeeks(ctx context.Context) (domain.AshiqWeeks, error)
	// PinAshiqWeek gives a week to one ashiq; "" gives it back.
	PinAshiqWeek(ctx context.Context, week, ashiqID string) error
	SetAshiqWeekExcluded(ctx context.Context, ids []string) error
}

func (s *Service) contentOK() error {
	if s.content == nil {
		return ErrUnavailable
	}
	return nil
}

const (
	searchCandidates = 40 // ranked by title
	maxHits          = 20
)

// Search is the command palette's search (Ctrl K): any part of a title or
// another name, in any case and with or without Azerbaijani letters
// («elesger» finds «Aşıq Ələsgər»). An exact title comes first.
func (s *Service) Search(ctx context.Context, p Principal, q string, limit int) ([]ItemSummary, error) {
	if err := Require(p, ActRead); err != nil {
		return nil, err
	}
	if err := s.contentOK(); err != nil {
		return nil, err
	}
	if len(q) > 200 {
		return nil, ValidationError{"query too long"}
	}
	if limit <= 0 || limit > maxHits {
		limit = maxHits
	}
	folded := search.Fold(q)
	if folded == "" {
		return []ItemSummary{}, nil
	}
	hits, err := s.content.Search(ctx, folded, EditableKinds, searchCandidates)
	if err != nil {
		return nil, err
	}
	RankHits(hits, folded)
	return hits[:min(limit, len(hits))], nil
}

// RankHits orders hits by how the title matches: the same, starts with the
// query, a word starts with it, contains it, another field matched. «Aşıq»
// before a name does not count. Then by kind, ashiqs first.
func RankHits(hits []ItemSummary, folded string) {
	bare := strings.TrimPrefix(folded, "asiq ")
	score := func(h ItemSummary) int {
		full := search.Fold(h.Title)
		t := strings.TrimPrefix(full, "asiq ")
		switch {
		case full == folded || t == bare:
			return 0
		case strings.HasPrefix(full, folded) || strings.HasPrefix(t, bare):
			return 1
		case strings.Contains(" "+t, " "+bare):
			return 2
		case strings.Contains(t, bare):
			return 3
		}
		return 4
	}
	slices.SortStableFunc(hits, func(a, b ItemSummary) int {
		return cmp.Or(cmp.Compare(score(a), score(b)), cmp.Compare(slices.Index(EditableKinds, a.Kind), slices.Index(EditableKinds, b.Kind)))
	})
}

// Get returns one item with the moves the editor may make.
func (s *Service) Get(ctx context.Context, p Principal, kind domain.Kind, id string) (ItemDoc, error) {
	if err := Require(p, ActRead); err != nil {
		return ItemDoc{}, err
	}
	if err := s.contentOK(); err != nil {
		return ItemDoc{}, err
	}
	if !slices.Contains(EditableKinds, kind) {
		return ItemDoc{}, ErrNotFound
	}
	doc, err := s.load(ctx, kind, id)
	if err != nil {
		return ItemDoc{}, err
	}
	doc.NextStates = NextStates(p.Role, kind, doc.Workflow)
	r := ReadinessOf(doc)
	doc.Readiness = &r
	return doc, nil
}

var slugRe = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

// Save creates (create=true) or updates an item. The workflow never changes
// here: a new item starts as draft, an update keeps its state.
func (s *Service) Save(ctx context.Context, p Principal, doc ItemDoc, create bool) (ItemDoc, error) {
	return s.save(ctx, p, SaveInput{Doc: doc, Create: create}, "")
}

// SaveInput is one save of the editor.
type SaveInput struct {
	Doc    ItemDoc
	Create bool
	// Relations replaces the relations starting at the item; nil = unchanged.
	Relations *[]domain.Relation
	// Incoming replaces the relations of other items that end at this one
	// (the author of a poem, the performers of a tune); nil = unchanged.
	Incoming *[]domain.Relation
	// Auto is a save nobody asked for: refused for a published item, whose
	// text would change on the site while it is being typed.
	Auto bool
}

// SaveItem is Save with everything the editor sends in one request.
func (s *Service) SaveItem(ctx context.Context, p Principal, in SaveInput) (ItemDoc, error) {
	if !in.Create && in.Doc.Rev <= 0 {
		if !CanEditKind(p.Role, in.Doc.Kind) {
			return ItemDoc{}, ErrForbidden
		}
		return ItemDoc{}, ValidationError{"rev is required"}
	}
	action := ""
	if in.Auto {
		action = actAutosaved
	}
	return s.save(ctx, p, in, action)
}

// prepare checks a document and completes it as it will be stored; it also
// returns the item as it is now. Nothing is written.
func (s *Service) prepare(ctx context.Context, p Principal, doc ItemDoc, create bool) (ready, old ItemDoc, slug string, err error) {
	if err := s.contentOK(); err != nil {
		return ItemDoc{}, ItemDoc{}, "", err
	}
	if !slices.Contains(EditableKinds, doc.Kind) {
		return ItemDoc{}, ItemDoc{}, "", ErrNotFound
	}
	if !CanEditKind(p.Role, doc.Kind) {
		return ItemDoc{}, ItemDoc{}, "", ErrForbidden
	}
	if err := validateEditorial(doc.Editorial); err != nil {
		return ItemDoc{}, ItemDoc{}, "", err
	}
	if doc.SEO != nil {
		if err := validateSEO(normSEO(*doc.SEO)); err != nil {
			return ItemDoc{}, ItemDoc{}, "", err
		}
	}
	var fields map[string]any
	dec := json.NewDecoder(bytes.NewReader(doc.Fields))
	dec.UseNumber()
	if err := dec.Decode(&fields); err != nil || fields == nil {
		return ItemDoc{}, ItemDoc{}, "", ValidationError{"fields must be a JSON object"}
	}
	if doc.Editorial.Unknown, err = normUnknown(doc.Kind, fields, doc.Editorial.Unknown); err != nil {
		return ItemDoc{}, ItemDoc{}, "", err
	}
	if err := s.applyImage(ctx, doc.Kind, fields); err != nil {
		return ItemDoc{}, ItemDoc{}, "", err
	}
	if err := s.applyPDF(ctx, doc.Kind, fields); err != nil {
		return ItemDoc{}, ItemDoc{}, "", err
	}
	if err := s.applyRich(ctx, doc.Kind, fields); err != nil {
		return ItemDoc{}, ItemDoc{}, "", err
	}
	if err := checkURLFields(fields, ""); err != nil {
		return ItemDoc{}, ItemDoc{}, "", err
	}
	if doc.Kind == domain.KindMedia {
		if err := s.normYouTube(ctx, fields, doc.Editorial.Rights); err != nil {
			return ItemDoc{}, ItemDoc{}, "", err
		}
	}
	// Sources have no slug of their own; a new one takes its id from "slug".
	slug, _ = fields["slug"].(string)
	if (create || doc.Kind != domain.KindSource) && (!slugRe.MatchString(slug) || len(slug) > 120) {
		return ItemDoc{}, ItemDoc{}, "", ValidationError{"slug: lowercase latin letters, digits and hyphens"}
	}
	now := s.now()
	if create {
		doc.ID = string(doc.Kind) + "-" + slug
		doc.Workflow = domain.WfDraft
	} else {
		old, err = s.load(ctx, doc.Kind, doc.ID)
		if err != nil {
			return ItemDoc{}, ItemDoc{}, "", err
		}
		doc.Workflow = old.Workflow
		doc.Editorial.IsSample = old.Editorial.IsSample
	}
	if doc.Kind == domain.KindAshiq {
		deriveName(fields, old)
	}
	fields["id"] = doc.ID
	raw, err := json.Marshal(fields)
	if err != nil {
		return ItemDoc{}, ItemDoc{}, "", err
	}
	doc.Fields, doc.UpdatedAt = raw, now
	return doc, old, slug, nil
}

// deriveName fills what follows from an ashiq's name: the name without
// «Aşıq» unless the editor gave another one, the letter of the alphabet
// index and the initial of the medallion.
func deriveName(fields map[string]any, old ItemDoc) {
	bare := func(f map[string]any) string {
		shown, _ := f["displayName"].(string)
		shown = strings.TrimSpace(shown)
		if rest, ok := strings.CutPrefix(shown, "Aşıq "); ok {
			return strings.TrimSpace(rest)
		}
		return shown
	}
	var was map[string]any
	_ = json.Unmarshal(old.Fields, &was) // none for a new item
	name, _ := fields["name"].(string)
	if name = strings.TrimSpace(name); name == "" || (was != nil && name == bare(was)) {
		name = bare(fields)
	}
	fields["name"], fields["letter"], fields["glyph"] = name, search.Letter(name), search.Letter(name)
}

// save is SaveItem; action names the audit and version entry ("" = created or
// updated).
func (s *Service) save(ctx context.Context, p Principal, in SaveInput, action string) (ItemDoc, error) {
	create := in.Create
	doc, old, slug, err := s.prepare(ctx, p, in.Doc, create)
	if err != nil {
		return ItemDoc{}, err
	}
	if in.Auto && old.Workflow == domain.WfPublished {
		return ItemDoc{}, ValidationError{"autosave: not for a published item"}
	}
	from := domain.Ref{Kind: doc.Kind, ID: doc.ID}
	if in.Relations != nil {
		if err := s.checkRelations(ctx, from, *in.Relations); err != nil {
			return ItemDoc{}, err
		}
		if err := needSource(old.Relations, *in.Relations); err != nil {
			return ItemDoc{}, err
		}
	}
	if in.Incoming != nil {
		if err := s.checkIncoming(ctx, from, *in.Incoming); err != nil {
			return ItemDoc{}, err
		}
		if err := needSource(old.Relations, *in.Incoming); err != nil {
			return ItemDoc{}, err
		}
	}
	if err := s.content.Save(ctx, doc, create); err != nil {
		return ItemDoc{}, err
	}
	relDiff, err := s.putRelations(ctx, from, old.Relations, in.Relations)
	if err != nil {
		return ItemDoc{}, err
	}
	incDiff, err := s.putIncoming(ctx, from, old.Relations, in.Incoming)
	if err != nil {
		return ItemDoc{}, err
	}
	s.queueRights(ctx, old, doc)
	s.queuePoster(ctx, old, doc)
	if err := s.followPDF(ctx, p, doc); err != nil {
		return ItemDoc{}, err
	}
	seoDiff, err := s.putSEO(ctx, doc, old.SEO)
	if err != nil {
		return ItemDoc{}, err
	}
	act, diff := "item_created", map[string]any{"fields": "created"}
	if !create {
		act, diff = "item_updated", Diff(old, doc)
		// SEO not sent means unchanged: only putSEO's own diff counts.
		for k := range diff {
			if strings.HasPrefix(k, "seo.") {
				delete(diff, k)
			}
		}
		for k, v := range seoDiff {
			diff[k] = v
		}
		if relDiff != nil {
			diff["relations"] = relDiff
		}
		if incDiff != nil {
			diff["incoming"] = incDiff
		}
		if err := s.slugMoved(ctx, p, doc.Kind, slugOf(old.Fields), slug); err != nil {
			return ItemDoc{}, err
		}
	}
	if action != "" {
		act = action
	}
	if err := s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: act,
		EntityKind: string(doc.Kind), EntityID: doc.ID, Diff: diff}); err != nil {
		return ItemDoc{}, err
	}
	var prev *ItemDoc
	if !create {
		prev = &old
	}
	if err := s.snapshot(ctx, p, prev, doc.Kind, doc.ID, act); err != nil {
		return ItemDoc{}, err
	}
	return s.Get(ctx, p, doc.Kind, doc.ID)
}

func validateEditorial(e EditorialDoc) error {
	if !slices.Contains(domain.SourceStatuses, e.SourceStatus) {
		return ValidationError{"unknown sourceStatus"}
	}
	if !slices.Contains(domain.AllRights, e.Rights) {
		return ValidationError{"unknown rights"}
	}
	if e.EditorNote != nil && len(*e.EditorNote) > 20000 {
		return ValidationError{"editorNote too long"}
	}
	if len(e.SourceIDs) > 200 {
		return ValidationError{"too many sources"}
	}
	return nil
}

// Transition moves an item along the workflow (M3-plan §4).
func (s *Service) Transition(ctx context.Context, p Principal, kind domain.Kind, id string, to domain.Workflow) (ItemDoc, error) {
	if err := s.contentOK(); err != nil {
		return ItemDoc{}, err
	}
	if err := Require(p, ActRead); err != nil {
		return ItemDoc{}, err
	}
	doc, err := s.content.Get(ctx, kind, id)
	if err != nil {
		return ItemDoc{}, err
	}
	act, ok := TransitionAction(doc.Workflow, to)
	if !ok {
		return ItemDoc{}, ValidationError{fmt.Sprintf("cannot move from %s to %s", doc.Workflow, to)}
	}
	if !Can(p.Role, act) || (act == ActEdit && !CanEditKind(p.Role, kind)) {
		return ItemDoc{}, ErrForbidden
	}
	if to == domain.WfPublished {
		if err := ReadyToPublish(doc); err != nil {
			return ItemDoc{}, err
		}
	}
	if err := s.content.SetWorkflow(ctx, kind, id, to, s.now()); err != nil {
		return ItemDoc{}, err
	}
	if err := s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "workflow",
		EntityKind: string(kind), EntityID: id, Diff: map[string]any{"workflow": []any{doc.Workflow, to}}}); err != nil {
		return ItemDoc{}, err
	}
	// A plan is for the stage it was made in: published or sent back, it ends.
	if s.team != nil {
		if err := s.team.DropPlan(ctx, domain.Ref{Kind: kind, ID: id}); err != nil {
			return ItemDoc{}, err
		}
	}
	if err := s.snapshot(ctx, p, &doc, kind, id, "workflow:"+string(to)); err != nil {
		return ItemDoc{}, err
	}
	return s.Get(ctx, p, kind, id)
}

// Delete moves a draft or archived item to the trash (super_admin,
// science_editor). Without history it removes the item for good
// (super_admin only), as in M3.
func (s *Service) Delete(ctx context.Context, p Principal, kind domain.Kind, id string) error {
	if err := s.contentOK(); err != nil {
		return err
	}
	act := ActTrash
	if s.hist == nil {
		act = ActDelete
	}
	if err := Require(p, act); err != nil {
		return err
	}
	doc, err := s.load(ctx, kind, id)
	if err != nil {
		return err
	}
	if doc.Workflow != domain.WfDraft && doc.Workflow != domain.WfArchived {
		return ValidationError{"only draft or archived items can be deleted"}
	}
	if s.hist != nil {
		if err := s.hist.PutTrash(ctx, TrashEntry{Kind: kind, ID: id, Title: TitleOf(doc), ActorEmail: p.Email,
			DeletedAt: s.now(), Doc: &doc}); err != nil {
			return err
		}
	}
	if err := s.content.Delete(ctx, kind, id); err != nil {
		return err
	}
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "item_deleted",
		EntityKind: string(kind), EntityID: id, Diff: map[string]any{"fields": json.RawMessage(doc.Fields)}})
}

// TitleOf is the display title of a document: the first of title,
// displayName, name, term, slug, id.
func TitleOf(d ItemDoc) string {
	var f map[string]any
	_ = json.Unmarshal(d.Fields, &f) // stored fields are valid JSON
	if t := TitleOfFields(f); t != "" {
		return t
	}
	if v, ok := f["slug"].(string); ok && v != "" {
		return v
	}
	return d.ID
}

// TitleOfFields is the title in an item's fields, "" without one.
func TitleOfFields(f map[string]any) string {
	for _, k := range []string{"title", "displayName", "name", "term"} {
		if v, ok := f[k].(string); ok && v != "" {
			return v
		}
	}
	return ""
}

// checkRelations completes the relations starting at from and refuses one
// that does not fit its type or points at a missing item.
func (s *Service) checkRelations(ctx context.Context, from domain.Ref, rels []domain.Relation) error {
	if len(rels) > 500 {
		return ValidationError{"too many relations"}
	}
	var refs []domain.Ref
	for i := range rels {
		r := &rels[i]
		r.From = from
		if r.Status == "" {
			r.Status = domain.SrcChecking
		}
		if !r.Valid() || !slices.Contains(domain.SourceStatuses, r.Status) {
			return ValidationError{fmt.Sprintf("relation %d: %s %s→%s is not allowed", i+1, r.Type, r.From.Kind, r.To.Kind)}
		}
		if r.ID == "" {
			r.ID = fmt.Sprintf("rel-%s-%s-%s-%s", from.ID, r.Type, r.To.Kind, r.To.ID)
		}
		refs = append(refs, r.To)
	}
	if len(refs) > 0 {
		exists, err := s.content.Exists(ctx, refs)
		if err != nil {
			return err
		}
		for _, ref := range refs {
			if !exists[ref] {
				return ValidationError{fmt.Sprintf("no %s with id %s", ref.Kind, ref.ID)}
			}
		}
	}
	return nil
}

// putRelations stores the relations when they differ from the old ones; the
// diff has the counts, as in SetRelations.
func (s *Service) putRelations(ctx context.Context, from domain.Ref, old []domain.Relation, rels *[]domain.Relation) (any, error) {
	if rels == nil {
		return nil, nil
	}
	was := outgoing(old, from)
	byID := func(a, b domain.Relation) int { return cmp.Compare(a.ID, b.ID) }
	now := slices.Clone(*rels)
	slices.SortFunc(was, byID)
	slices.SortFunc(now, byID)
	if len(was) == len(now) && (len(now) == 0 || reflect.DeepEqual(was, now)) {
		return nil, nil
	}
	if err := s.content.SetRelations(ctx, from, *rels); err != nil {
		return nil, err
	}
	return []any{len(was), len(now)}, nil
}

// checkIncoming completes the relations of other items that end at to.
func (s *Service) checkIncoming(ctx context.Context, to domain.Ref, rels []domain.Relation) error {
	if len(rels) > 5000 {
		return ValidationError{"too many relations"}
	}
	var refs []domain.Ref
	for i := range rels {
		r := &rels[i]
		r.To = to
		if r.Status == "" {
			r.Status = domain.SrcChecking
		}
		if r.From == to || !r.Valid() || !slices.Contains(domain.SourceStatuses, r.Status) {
			return ValidationError{fmt.Sprintf("relation %d: %s %s→%s is not allowed", i+1, r.Type, r.From.Kind, r.To.Kind)}
		}
		if r.ID == "" {
			r.ID = fmt.Sprintf("rel-%s-%s-%s-%s", r.From.ID, r.Type, to.Kind, to.ID)
		}
		refs = append(refs, r.From)
	}
	if len(refs) == 0 {
		return nil
	}
	exists, err := s.content.Exists(ctx, refs)
	if err != nil {
		return err
	}
	for _, ref := range refs {
		if !exists[ref] {
			return ValidationError{fmt.Sprintf("no %s with id %s", ref.Kind, ref.ID)}
		}
	}
	return nil
}

// needSource: a tune is tied to an ashiq only with a source (owner's rule).
// Ties imported before the rule stay until an editor touches them.
func needSource(old, rels []domain.Relation) error {
	for i, r := range rels {
		if !slices.Contains(domain.AshiqHavaTypes, r.Type) || (r.SourceID != nil && *r.SourceID != "") {
			continue
		}
		if !slices.ContainsFunc(old, func(o domain.Relation) bool {
			return o.ID == r.ID && o.Type == r.Type && (o.SourceID == nil || *o.SourceID == "")
		}) {
			return ValidationError{fmt.Sprintf("relation %d needs a source", i+1)}
		}
	}
	return nil
}

func (s *Service) putIncoming(ctx context.Context, to domain.Ref, old []domain.Relation, rels *[]domain.Relation) (any, error) {
	if rels == nil {
		return nil, nil
	}
	var was []domain.Relation
	for _, r := range old {
		if r.To == to && r.From != to {
			was = append(was, r)
		}
	}
	byID := func(a, b domain.Relation) int { return cmp.Compare(a.ID, b.ID) }
	now := slices.Clone(*rels)
	slices.SortFunc(was, byID)
	slices.SortFunc(now, byID)
	if len(was) == len(now) && (len(now) == 0 || reflect.DeepEqual(was, now)) {
		return nil, nil
	}
	if err := s.content.SetIncoming(ctx, to, now); err != nil {
		return nil, err
	}
	return []any{len(was), len(now)}, nil
}

// MaxTitles is how many names one request asks for.
const MaxTitles = 200

// Titles returns the names of items, so that the editor never shows an id.
func (s *Service) Titles(ctx context.Context, p Principal, refs []domain.Ref) (map[domain.Ref]string, error) {
	if err := s.contentOK(); err != nil {
		return nil, err
	}
	if err := Require(p, ActRead); err != nil {
		return nil, err
	}
	if len(refs) > MaxTitles {
		return nil, ValidationError{fmt.Sprintf("at most %d items at once", MaxTitles)}
	}
	return s.content.Titles(ctx, refs)
}

// SetRelations replaces the relations starting at an item. Every relation
// must fit its type (Relation.Valid) and point at existing items.
func (s *Service) SetRelations(ctx context.Context, p Principal, kind domain.Kind, id string, rels []domain.Relation) (ItemDoc, error) {
	if err := s.contentOK(); err != nil {
		return ItemDoc{}, err
	}
	if !CanEditKind(p.Role, kind) {
		return ItemDoc{}, ErrForbidden
	}
	old, err := s.content.Get(ctx, kind, id)
	if err != nil {
		return ItemDoc{}, err
	}
	from := domain.Ref{Kind: kind, ID: id}
	if err := s.checkRelations(ctx, from, rels); err != nil {
		return ItemDoc{}, err
	}
	if err := needSource(old.Relations, rels); err != nil {
		return ItemDoc{}, err
	}
	if err := s.content.SetRelations(ctx, from, rels); err != nil {
		return ItemDoc{}, err
	}
	if err := s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "relations_updated",
		EntityKind: string(kind), EntityID: id, Diff: map[string]any{"relations": []any{len(outgoing(old.Relations, from)), len(rels)}}}); err != nil {
		return ItemDoc{}, err
	}
	if err := s.snapshot(ctx, p, &old, kind, id, "relations_updated"); err != nil {
		return ItemDoc{}, err
	}
	return s.Get(ctx, p, kind, id)
}

func outgoing(rels []domain.Relation, from domain.Ref) []domain.Relation {
	var out []domain.Relation
	for _, r := range rels {
		if r.From == from {
			out = append(out, r)
		}
	}
	return out
}

// Featured returns the home page selection.
func (s *Service) Featured(ctx context.Context, p Principal) (domain.Featured, error) {
	if err := Require(p, ActRead); err != nil {
		return domain.Featured{}, err
	}
	if err := s.contentOK(); err != nil {
		return domain.Featured{}, err
	}
	f, err := s.content.Featured(ctx)
	if err != nil {
		return domain.Featured{}, err
	}
	// Items that are gone (the samples the slots began with) are not offered
	// again: saving the list then drops them.
	refs := []domain.Ref{}
	for _, id := range f.AshiqIDs {
		refs = append(refs, domain.Ref{Kind: domain.KindAshiq, ID: id})
	}
	for _, id := range f.HavaIDs {
		refs = append(refs, domain.Ref{Kind: domain.KindHava, ID: id})
	}
	if f.HavaOfWeek != nil {
		refs = append(refs, domain.Ref{Kind: domain.KindHava, ID: f.HavaOfWeek.HavaID})
	}
	exists, err := s.content.Exists(ctx, refs)
	if err != nil {
		return domain.Featured{}, err
	}
	gone := func(k domain.Kind) func(string) bool {
		return func(id string) bool { return !exists[domain.Ref{Kind: k, ID: id}] }
	}
	f.AshiqIDs = slices.DeleteFunc(slices.Clone(f.AshiqIDs), gone(domain.KindAshiq))
	f.HavaIDs = slices.DeleteFunc(slices.Clone(f.HavaIDs), gone(domain.KindHava))
	if f.HavaOfWeek != nil && gone(domain.KindHava)(f.HavaOfWeek.HavaID) {
		f.HavaOfWeek = nil
	}
	return f, nil
}

// SetFeatured replaces the home page selection; every id must exist.
func (s *Service) SetFeatured(ctx context.Context, p Principal, f domain.Featured) (domain.Featured, error) {
	if err := s.contentOK(); err != nil {
		return domain.Featured{}, err
	}
	if err := Require(p, ActFeatured); err != nil {
		return domain.Featured{}, err
	}
	if len(f.AshiqIDs) > 12 || len(f.HavaIDs) > 12 {
		return domain.Featured{}, ValidationError{"at most 12 items per list"}
	}
	var refs []domain.Ref
	for _, id := range f.AshiqIDs {
		refs = append(refs, domain.Ref{Kind: domain.KindAshiq, ID: id})
	}
	for _, id := range f.HavaIDs {
		refs = append(refs, domain.Ref{Kind: domain.KindHava, ID: id})
	}
	if f.HavaOfWeek != nil {
		refs = append(refs, domain.Ref{Kind: domain.KindHava, ID: f.HavaOfWeek.HavaID})
	}
	if len(refs) > 0 {
		exists, err := s.content.Exists(ctx, refs)
		if err != nil {
			return domain.Featured{}, err
		}
		for _, r := range refs {
			if !exists[r] {
				return domain.Featured{}, ValidationError{fmt.Sprintf("no %s with id %s", r.Kind, r.ID)}
			}
		}
	}
	old, err := s.content.Featured(ctx)
	if err != nil {
		return domain.Featured{}, err
	}
	if err := s.content.SetFeatured(ctx, f); err != nil {
		return domain.Featured{}, err
	}
	if err := s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "featured_updated",
		EntityKind: "featured", EntityID: "home", Diff: map[string]any{"featured": []any{old, f}}}); err != nil {
		return domain.Featured{}, err
	}
	return f, nil
}

// Diff compares two versions field by field: {field: [old, new]}.
func Diff(old, cur ItemDoc) map[string]any {
	out := map[string]any{}
	var a, b map[string]any
	_ = json.Unmarshal(old.Fields, &a)
	_ = json.Unmarshal(cur.Fields, &b)
	keys := map[string]bool{}
	for k := range a {
		keys[k] = true
	}
	for k := range b {
		keys[k] = true
	}
	for k := range keys {
		if k == "updatedAt" || k == "isDraft" {
			continue
		}
		if !reflect.DeepEqual(a[k], b[k]) {
			out[k] = []any{a[k], b[k]}
		}
	}
	ea, _ := json.Marshal(old.Editorial)
	eb, _ := json.Marshal(cur.Editorial)
	var ma, mb map[string]any
	_ = json.Unmarshal(ea, &ma)
	_ = json.Unmarshal(eb, &mb)
	for k := range ma {
		if _, ok := mb[k]; !ok {
			mb[k] = nil
		}
	}
	for k := range mb {
		if !reflect.DeepEqual(ma[k], mb[k]) {
			out["editorial."+k] = []any{ma[k], mb[k]}
		}
	}
	sa, sb := old.SEO, cur.SEO
	if sa == nil {
		sa = &SEO{}
	}
	if sb == nil {
		sb = &SEO{}
	}
	for k, pair := range map[string][2]any{
		"seo.title": {deref(sa.Title), deref(sb.Title)}, "seo.description": {deref(sa.Description), deref(sb.Description)},
		"seo.ogImage": {deref(sa.OGImage), deref(sb.OGImage)}, "seo.noindex": {sa.NoIndex, sb.NoIndex},
	} {
		if pair[0] != pair[1] {
			out[k] = []any{pair[0], pair[1]}
		}
	}
	return out
}

func deref(p *string) any {
	if p == nil {
		return nil
	}
	return *p
}
