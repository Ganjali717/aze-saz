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
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// EditableKinds are the content kinds the CMS edits.
var EditableKinds = []domain.Kind{
	domain.KindAshiq, domain.KindHava, domain.KindPoem, domain.KindPublication, domain.KindMedia,
	domain.KindNotation, domain.KindPlace, domain.KindSource, domain.KindNews, domain.KindLesson,
	domain.KindArchive, domain.KindPage, domain.KindInstrument, domain.KindGlossary,
}

// ItemSummary is a row of the CMS list.
type ItemSummary struct {
	Kind         domain.Kind         `json:"kind"`
	ID           string              `json:"id"`
	Slug         string              `json:"slug"`
	Title        string              `json:"title"`
	Workflow     domain.Workflow     `json:"workflow"`
	SourceStatus domain.SourceStatus `json:"sourceStatus"`
	Rights       domain.Rights       `json:"rights"`
	IsSample     bool                `json:"isSample"`
	UpdatedAt    time.Time           `json:"updatedAt"`
}

// EditorialDoc is the editorial envelope as the CMS edits it.
type EditorialDoc struct {
	SourceStatus domain.SourceStatus `json:"sourceStatus"`
	Rights       domain.Rights       `json:"rights"`
	EditorNote   *string             `json:"editorNote"`
	SourceIDs    []string            `json:"sourceIds"`
	IsSample     bool                `json:"isSample"`
}

// ItemDoc is one item for the editor: the typed fields as JSON plus the
// editorial envelope and the item's relations.
type ItemDoc struct {
	Kind      domain.Kind       `json:"kind"`
	ID        string            `json:"id"`
	Workflow  domain.Workflow   `json:"workflow"`
	UpdatedAt time.Time         `json:"updatedAt"`
	Editorial EditorialDoc      `json:"editorial"`
	Fields    json.RawMessage   `json:"fields"`
	Relations []domain.Relation `json:"relations"`
	// SEO overrides of the item's page; nil = none (or not sent: unchanged).
	SEO *SEO `json:"seo,omitempty"`
	// NextStates is filled for the requesting editor.
	NextStates []domain.Workflow `json:"nextStates"`
}

// ListParams filters the CMS list.
type ListParams struct {
	Kind     domain.Kind
	Workflow domain.Workflow
	Text     string
	After    *store.Cursor
	Limit    int
}

// Content is the CMS storage of content items.
type Content interface {
	List(ctx context.Context, p ListParams) ([]ItemSummary, *store.Cursor, error)
	// Search returns at most limit items whose names hold every word of the
	// folded query, the best candidates first.
	Search(ctx context.Context, folded string, kinds []domain.Kind, limit int) ([]ItemSummary, error)
	Get(ctx context.Context, kind domain.Kind, id string) (ItemDoc, error) // ErrNotFound
	// Save validates the typed fields (decoded into the domain type) and
	// writes the item with its derived index; create fails on a taken id or
	// slug with ErrConflict.
	Save(ctx context.Context, doc ItemDoc, create bool) error
	SetWorkflow(ctx context.Context, kind domain.Kind, id string, wf domain.Workflow, at time.Time) error
	Delete(ctx context.Context, kind domain.Kind, id string) error
	// SetRelations replaces the relations that start at from.
	SetRelations(ctx context.Context, from domain.Ref, rels []domain.Relation) error
	Exists(ctx context.Context, refs []domain.Ref) (map[domain.Ref]bool, error)
	Featured(ctx context.Context) (domain.Featured, error)
	SetFeatured(ctx context.Context, f domain.Featured) error
}

func (s *Service) contentOK() error {
	if s.content == nil {
		return ErrUnavailable
	}
	return nil
}

// List returns the CMS list (every workflow state).
func (s *Service) List(ctx context.Context, p Principal, lp ListParams) ([]ItemSummary, *store.Cursor, error) {
	if err := Require(p, ActRead); err != nil {
		return nil, nil, err
	}
	if err := s.contentOK(); err != nil {
		return nil, nil, err
	}
	if lp.Kind != "" && !slices.Contains(EditableKinds, lp.Kind) {
		return nil, nil, ValidationError{"unknown kind"}
	}
	if lp.Workflow != "" && !slices.Contains(domain.Workflows, lp.Workflow) {
		return nil, nil, ValidationError{"unknown workflow"}
	}
	if lp.Limit <= 0 || lp.Limit > 100 {
		lp.Limit = 50
	}
	if len(lp.Text) > 200 {
		return nil, nil, ValidationError{"query too long"}
	}
	lp.Text = search.Fold(lp.Text)
	return s.content.List(ctx, lp)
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
	return doc, nil
}

var slugRe = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

// Save creates (create=true) or updates an item. The workflow never changes
// here: a new item starts as draft, an update keeps its state.
func (s *Service) Save(ctx context.Context, p Principal, doc ItemDoc, create bool) (ItemDoc, error) {
	return s.save(ctx, p, doc, create, "")
}

// save is Save; action names the audit and version entry ("" = created or
// updated).
func (s *Service) save(ctx context.Context, p Principal, doc ItemDoc, create bool, action string) (ItemDoc, error) {
	if err := s.contentOK(); err != nil {
		return ItemDoc{}, err
	}
	if !slices.Contains(EditableKinds, doc.Kind) {
		return ItemDoc{}, ErrNotFound
	}
	if !CanEditKind(p.Role, doc.Kind) {
		return ItemDoc{}, ErrForbidden
	}
	if err := validateEditorial(doc.Editorial); err != nil {
		return ItemDoc{}, err
	}
	if doc.SEO != nil {
		if err := validateSEO(normSEO(*doc.SEO)); err != nil {
			return ItemDoc{}, err
		}
	}
	var fields map[string]any
	dec := json.NewDecoder(bytes.NewReader(doc.Fields))
	dec.UseNumber()
	if err := dec.Decode(&fields); err != nil || fields == nil {
		return ItemDoc{}, ValidationError{"fields must be a JSON object"}
	}
	if err := checkURLFields(fields, ""); err != nil {
		return ItemDoc{}, err
	}
	if doc.Kind == domain.KindMedia {
		if err := s.normYouTube(ctx, fields, doc.Editorial.Rights); err != nil {
			return ItemDoc{}, err
		}
	}
	// Sources have no slug of their own; a new one takes its id from "slug".
	slug, _ := fields["slug"].(string)
	if (create || doc.Kind != domain.KindSource) && (!slugRe.MatchString(slug) || len(slug) > 120) {
		return ItemDoc{}, ValidationError{"slug: lowercase latin letters, digits and hyphens"}
	}
	now := s.now()
	var old ItemDoc
	if create {
		doc.ID = string(doc.Kind) + "-" + slug
		doc.Workflow = domain.WfDraft
	} else {
		var err error
		old, err = s.load(ctx, doc.Kind, doc.ID)
		if err != nil {
			return ItemDoc{}, err
		}
		doc.Workflow = old.Workflow
		doc.Editorial.IsSample = old.Editorial.IsSample
	}
	fields["id"] = doc.ID
	raw, err := json.Marshal(fields)
	if err != nil {
		return ItemDoc{}, err
	}
	doc.Fields, doc.UpdatedAt = raw, now
	if err := s.content.Save(ctx, doc, create); err != nil {
		return ItemDoc{}, err
	}
	s.queuePoster(ctx, old, doc)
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
	for _, k := range []string{"title", "displayName", "name", "term", "slug"} {
		if v, ok := f[k].(string); ok && v != "" {
			return v
		}
	}
	return d.ID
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
	if len(rels) > 500 {
		return ItemDoc{}, ValidationError{"too many relations"}
	}
	var refs []domain.Ref
	for i := range rels {
		r := &rels[i]
		r.From = from
		if r.Status == "" {
			r.Status = domain.SrcChecking
		}
		if !r.Valid() || !slices.Contains(domain.SourceStatuses, r.Status) {
			return ItemDoc{}, ValidationError{fmt.Sprintf("relation %d: %s %s→%s is not allowed", i+1, r.Type, r.From.Kind, r.To.Kind)}
		}
		if r.ID == "" {
			r.ID = fmt.Sprintf("rel-%s-%s-%s-%s", id, r.Type, r.To.Kind, r.To.ID)
		}
		refs = append(refs, r.To)
	}
	if len(refs) > 0 {
		exists, err := s.content.Exists(ctx, refs)
		if err != nil {
			return ItemDoc{}, err
		}
		for _, ref := range refs {
			if !exists[ref] {
				return ItemDoc{}, ValidationError{fmt.Sprintf("no %s with id %s", ref.Kind, ref.ID)}
			}
		}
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
	return s.content.Featured(ctx)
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

// ReadyToPublish is the rule of prototype v2: «Mənbə və hüquq sahələri
// doldurulmadan material dərc edilə bilməz». Rights must be decided and at
// least one source named. Editorial pages and sources themselves are exempt.
func ReadyToPublish(doc ItemDoc) error {
	if doc.Editorial.Rights == domain.RightsUnknown || doc.Editorial.Rights == domain.RightsPending {
		return ValidationError{"rights must be decided before publishing"}
	}
	if doc.Kind != domain.KindPage && doc.Kind != domain.KindSource && len(doc.Editorial.SourceIDs) == 0 {
		return ValidationError{"name at least one source before publishing"}
	}
	return nil
}
