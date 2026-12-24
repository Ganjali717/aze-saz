package cms

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"slices"
	"strings"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// The builder of the lineage (EM 24.12). The live links are the relations of
// the ashiqs, the same the editor of an ashiq shows. Beside them stand
// drafts: new, changed and removed links. Editors propose, a publisher
// brings all of it to the site at once.

// LineageTypes are the links the builder draws.
var LineageTypes = []domain.RelationType{domain.RelTeacherOf, domain.RelFamilyOf, domain.RelPeerOf}

// States of a link in the builder.
const (
	LinkLive      = "live"
	LinkNew       = "new"
	LinkChanged   = "changed"
	LinkRemoved   = "removed"
	LinkSuggested = "suggested" // found in a text, waits for an editor
	LinkRejected  = "rejected"  // not suggested again
)

// LineageAshiq is a node of the builder; also of those not yet published.
type LineageAshiq struct {
	ID        string          `json:"id"`
	Slug      string          `json:"slug"`
	Name      string          `json:"displayName"`
	Glyph     string          `json:"glyph"`
	Period    string          `json:"period"`
	Place     string          `json:"place"`
	BirthYear *int            `json:"birthYear"`
	DeathYear *int            `json:"deathYear"`
	Workflow  domain.Workflow `json:"workflow"`
	Bio       string          `json:"-"`
	SourceIDs []string        `json:"-"`
}

// LineageLink is a link in the builder.
type LineageLink struct {
	// ID is the draft's, or the relation's while there is no draft.
	ID         string              `json:"id"`
	RelationID string              `json:"relationId"` // "" for a new one
	State      string              `json:"state"`
	Type       domain.RelationType `json:"type"`
	From       string              `json:"from"`
	To         string              `json:"to"`
	SourceID   *string             `json:"sourceId"`
	Page       *string             `json:"page"`
	// Status is confirmed («dəqiq») or anything else («ehtimal»).
	Status     domain.SourceStatus `json:"status"`
	Note       *string             `json:"note"`
	Years      *string             `json:"years"`
	Snippet    string              `json:"snippet"`
	ActorEmail string              `json:"actorEmail"`
}

// LineageVersion is a published state of the whole tree.
type LineageVersion struct {
	N          int       `json:"n"`
	Links      int       `json:"links"`
	ActorEmail string    `json:"actorEmail"`
	At         time.Time `json:"at"`
}

// LineageState is what a version keeps.
type LineageState struct {
	Links []domain.Relation  `json:"links"`
	Pins  map[string]float64 `json:"pins"`
}

// LineageDoc is the builder's whole picture.
type LineageDoc struct {
	Ashiqs      []LineageAshiq     `json:"ashiqs"`
	Links       []LineageLink      `json:"links"`
	Suggestions []LineageLink      `json:"suggestions"`
	Pins        map[string]float64 `json:"pins"`        // ashiq id → row
	PinsChanged bool               `json:"pinsChanged"` // not published yet
	Warnings    []LineageWarning   `json:"warnings"`
	Versions    []LineageVersion   `json:"versions"`
	Sources     map[string]string  `json:"sources"` // titles
	// HideUnproven is the setting of the site, for the preview.
	HideUnproven bool `json:"hideUnproven"`
}

// LineageStore keeps the drafts of the builder.
type LineageStore interface {
	LineageAshiqs(ctx context.Context) ([]LineageAshiq, error)
	LineageRelations(ctx context.Context) ([]domain.Relation, error)
	LineageDrafts(ctx context.Context) ([]LineageLink, error) // all states but live
	// PutLineageDraft adds or replaces the draft with the same id or the
	// same ends; ErrNotFound for an unknown id.
	PutLineageDraft(ctx context.Context, l LineageLink, at time.Time) (string, error)
	DropLineageDraft(ctx context.Context, id string) error // ErrNotFound
	LineagePins(ctx context.Context, live bool) (map[string]float64, error)
	PutLineagePins(ctx context.Context, pins map[string]float64) error // the draft ones
	// PublishLineage puts and removes the relations, drops the drafts, makes
	// the pins live and keeps the state as the next version, all or nothing.
	// touched get a new rev.
	PublishLineage(ctx context.Context, put []domain.Relation, remove, drafts []string, touched []domain.Ref, v LineageState, actor string, at time.Time) (int, error)
	LineageVersions(ctx context.Context) ([]LineageVersion, error)
	LineageVersion(ctx context.Context, n int) (LineageState, error) // ErrNotFound
}

// SetLineage turns on the builder of the lineage.
func (s *Service) SetLineage(l LineageStore) { s.lineage = l }

func (s *Service) lineageOK(p Principal, publish bool) error {
	if publish && !Can(p.Role, ActPublish) || !CanEditKind(p.Role, domain.KindAshiq) {
		return ErrForbidden
	}
	if s.lineage == nil || s.content == nil {
		return ErrUnavailable
	}
	return nil
}

func linkOf(r domain.Relation) LineageLink {
	return LineageLink{ID: r.ID, RelationID: r.ID, State: LinkLive, Type: r.Type, From: r.From.ID, To: r.To.ID, SourceID: r.SourceID,
		Page: r.Page, Status: r.Status, Note: r.Note, Years: r.Years}
}

// lineageLinks lays the drafts over the live links.
func (s *Service) lineageLinks(ctx context.Context) (links, waiting []LineageLink, err error) {
	rels, err := s.lineage.LineageRelations(ctx)
	if err != nil {
		return nil, nil, err
	}
	drafts, err := s.lineage.LineageDrafts(ctx)
	if err != nil {
		return nil, nil, err
	}
	links, waiting = []LineageLink{}, []LineageLink{}
	over := map[string]LineageLink{}
	for _, d := range drafts {
		switch {
		case d.State == LinkSuggested:
			waiting = append(waiting, d)
		case d.State == LinkRejected:
		case d.RelationID != "":
			over[d.RelationID] = d
		default:
			links = append(links, d)
		}
	}
	for _, r := range rels {
		if d, ok := over[r.ID]; ok {
			links = append(links, d)
		} else {
			links = append(links, linkOf(r))
		}
	}
	return links, waiting, nil
}

// Lineage is the builder's picture: who, the links with the drafts over
// them, what the texts suggest and what looks wrong.
func (s *Service) Lineage(ctx context.Context, p Principal) (LineageDoc, error) {
	if err := Require(p, ActRead); err != nil {
		return LineageDoc{}, err
	}
	if s.lineage == nil || s.content == nil {
		return LineageDoc{}, ErrUnavailable
	}
	var d LineageDoc
	var err error
	if d.Ashiqs, err = s.lineage.LineageAshiqs(ctx); err != nil {
		return d, err
	}
	if d.Links, d.Suggestions, err = s.lineageLinks(ctx); err != nil {
		return d, err
	}
	if d.Pins, err = s.lineage.LineagePins(ctx, false); err != nil {
		return d, err
	}
	live, err := s.lineage.LineagePins(ctx, true)
	if err != nil {
		return d, err
	}
	d.PinsChanged = !samePins(live, d.Pins)
	if d.Versions, err = s.lineage.LineageVersions(ctx); err != nil {
		return d, err
	}
	site, err := s.Public(ctx)
	if err != nil {
		return d, err
	}
	d.HideUnproven = site.Lineage.HideUnproven
	d.Warnings = CheckLineage(d.Ashiqs, d.Links)
	var refs []domain.Ref
	for _, l := range slices.Concat(d.Links, d.Suggestions) {
		if ref := (domain.Ref{Kind: domain.KindSource, ID: textOf(l.SourceID)}); ref.ID != "" && !slices.Contains(refs, ref) {
			refs = append(refs, ref)
		}
	}
	d.Sources = map[string]string{}
	titles, err := s.content.Titles(ctx, refs)
	for r, t := range titles {
		d.Sources[r.ID] = t
	}
	return d, err
}

func samePins(a, b map[string]float64) bool {
	if len(a) != len(b) {
		return false
	}
	for k, v := range a {
		if w, ok := b[k]; !ok || math.Abs(v-w) > 1e-6 {
			return false
		}
	}
	return true
}

func textOf(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func (s *Service) auditLineage(ctx context.Context, p Principal, action, id string, diff map[string]any) error {
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: action, EntityKind: "lineage", EntityID: id, Diff: diff})
}

// said is a link for the audit log.
func said(l *LineageLink) any {
	if l == nil {
		return nil
	}
	return map[string]any{"type": l.Type, "from": l.From, "to": l.To, "sourceId": l.SourceID, "page": l.Page, "status": l.Status, "note": l.Note, "years": l.Years, "state": l.State}
}

// checkLink normalises a link an editor has filled in. A source is needed.
func (s *Service) checkLink(ctx context.Context, l *LineageLink) error {
	if !slices.Contains(LineageTypes, l.Type) || l.From == "" || l.To == "" || l.From == l.To {
		return ValidationError{"lineage: two different ashiqs and a known kind of link"}
	}
	if !slices.Contains([]domain.SourceStatus{domain.SrcConfirmed, domain.SrcChecking}, l.Status) {
		return ValidationError{"lineage: certainty is confirmed or checking"}
	}
	for _, f := range []**string{&l.SourceID, &l.Page, &l.Note, &l.Years} {
		if *f != nil {
			if v := strings.TrimSpace(**f); v == "" {
				*f = nil
			} else {
				*f = &v
			}
		}
	}
	if l.SourceID == nil {
		return ValidationError{"lineage: a link needs a source"}
	}
	if !plain(textOf(l.Page), 60) || !plain(textOf(l.Years), 60) || !plain(textOf(l.Note), 500) {
		return ValidationError{"lineage: page and years up to 60 characters, a note up to 500, no < >"}
	}
	refs := []domain.Ref{{Kind: domain.KindAshiq, ID: l.From}, {Kind: domain.KindAshiq, ID: l.To}, {Kind: domain.KindSource, ID: *l.SourceID}}
	have, err := s.content.Exists(ctx, refs)
	if err != nil {
		return err
	}
	for _, r := range refs {
		if !have[r] {
			return ValidationError{fmt.Sprintf("no %s with id %s", r.Kind, r.ID)}
		}
	}
	return nil
}

// find returns the link or suggestion with this id as it is now.
func (s *Service) findLink(ctx context.Context, id string) (*LineageLink, error) {
	links, waiting, err := s.lineageLinks(ctx)
	if err != nil {
		return nil, err
	}
	all := slices.Concat(links, waiting)
	if i := slices.IndexFunc(all, func(l LineageLink) bool { return l.ID == id }); i >= 0 {
		return &all[i], nil
	}
	return nil, ErrNotFound
}

// SaveLink keeps a link as a draft: a new one, a change of a live one, or a
// suggestion the editor accepts (l.ID names what it replaces).
func (s *Service) SaveLink(ctx context.Context, p Principal, l LineageLink) (string, error) {
	if err := s.lineageOK(p, false); err != nil {
		return "", err
	}
	if err := s.checkLink(ctx, &l); err != nil {
		return "", err
	}
	links, _, err := s.lineageLinks(ctx)
	if err != nil {
		return "", err
	}
	var old *LineageLink
	if l.ID != "" {
		if old, err = s.findLink(ctx, l.ID); err != nil {
			return "", err
		}
		l.RelationID, l.Snippet = old.RelationID, old.Snippet
	} else {
		l.RelationID, l.Snippet = "", ""
	}
	for _, o := range links {
		same := o.Type == l.Type && (o.From == l.From && o.To == l.To || l.Type == domain.RelPeerOf && o.From == l.To && o.To == l.From)
		if o.ID != l.ID && same {
			return "", ValidationError{"lineage: this link is there already"}
		}
	}
	l.State = LinkNew
	if l.RelationID != "" {
		l.State = LinkChanged
	}
	if old != nil && old.State == LinkLive {
		l.ID = "" // the first draft over a live link
	}
	l.ActorEmail = p.Email
	id, err := s.lineage.PutLineageDraft(ctx, l, s.now())
	if err != nil {
		return "", err
	}
	return id, s.auditLineage(ctx, p, "lineage_link_saved", id, map[string]any{"link": []any{said(old), said(&l)}})
}

// DropLink takes a link away: a draft or a suggestion at once, a live link
// with the next publishing.
func (s *Service) DropLink(ctx context.Context, p Principal, id string) error {
	if err := s.lineageOK(p, false); err != nil {
		return err
	}
	old, err := s.findLink(ctx, id)
	if err != nil {
		return err
	}
	l := *old
	l.ActorEmail = p.Email
	switch {
	case old.State == LinkSuggested:
		l.State = LinkRejected
	case old.State == LinkLive:
		l.ID, l.State = "", LinkRemoved
	default: // a draft: back to what is live
		if err := s.lineage.DropLineageDraft(ctx, id); err != nil {
			return err
		}
		return s.auditLineage(ctx, p, "lineage_link_dropped", id, map[string]any{"link": []any{said(old), nil}})
	}
	if _, err := s.lineage.PutLineageDraft(ctx, l, s.now()); err != nil {
		return err
	}
	return s.auditLineage(ctx, p, "lineage_link_dropped", id, map[string]any{"link": []any{said(old), said(&l)}})
}

// SetPins keeps the rows editors have fixed on the canvas.
func (s *Service) SetPins(ctx context.Context, p Principal, pins map[string]float64) error {
	if err := s.lineageOK(p, false); err != nil {
		return err
	}
	people, err := s.lineage.LineageAshiqs(ctx)
	if err != nil {
		return err
	}
	for id, row := range pins {
		if math.IsNaN(row) || math.Abs(row) > 5000 || !slices.ContainsFunc(people, func(a LineageAshiq) bool { return a.ID == id }) {
			return ValidationError{"lineage: a place for a known ashiq, from -5000 to 5000"}
		}
	}
	old, err := s.lineage.LineagePins(ctx, false)
	if err != nil {
		return err
	}
	if err := s.lineage.PutLineagePins(ctx, pins); err != nil {
		return err
	}
	return s.auditLineage(ctx, p, "lineage_pins", "", map[string]any{"pins": []any{len(old), len(pins)}})
}

// ScanLineage reads the biographies and adds what is new as suggestions. The
// import runs it as well; nothing of it is live.
func (s *Service) ScanLineage(ctx context.Context, p Principal) (int, error) {
	if err := s.lineageOK(p, false); err != nil {
		return 0, err
	}
	n, err := SuggestLineage(ctx, s.lineage, p.Email, s.now())
	if err != nil || n == 0 {
		return n, err
	}
	return n, s.auditLineage(ctx, p, "lineage_scanned", "", map[string]any{"suggestions": []any{0, n}})
}

// SuggestLineage is the scan itself, for the import without a person.
func SuggestLineage(ctx context.Context, st LineageStore, actor string, at time.Time) (int, error) {
	people, err := st.LineageAshiqs(ctx)
	if err != nil {
		return 0, err
	}
	rels, err := st.LineageRelations(ctx)
	if err != nil {
		return 0, err
	}
	drafts, err := st.LineageDrafts(ctx)
	if err != nil {
		return 0, err
	}
	key := func(t domain.RelationType, from, to string) string { return string(t) + " " + from + " " + to }
	known := map[string]bool{}
	for _, r := range rels {
		known[key(r.Type, r.From.ID, r.To.ID)] = true
	}
	for _, d := range drafts { // the rejected ones too
		known[key(d.Type, d.From, d.To)] = true
	}
	n := 0
	for _, me := range people {
		for _, f := range FindLinks(me, people) {
			// Two texts may say the same, or the opposite: the first one counts.
			if known[key(f.Type, f.From, f.To)] || known[key(f.Type, f.To, f.From)] {
				continue
			}
			known[key(f.Type, f.From, f.To)] = true
			l := LineageLink{State: LinkSuggested, Type: f.Type, From: f.From, To: f.To, Status: domain.SrcChecking, Snippet: f.Snippet, ActorEmail: actor}
			if len(me.SourceIDs) > 0 {
				l.SourceID = &me.SourceIDs[0]
			}
			if _, err := st.PutLineageDraft(ctx, l, at); err != nil {
				return n, err
			}
			n++
		}
	}
	return n, nil
}

// PublishLineage brings the drafts to the site. A ring of teachers, a link
// twice or a new link without a source stop it.
func (s *Service) PublishLineage(ctx context.Context, p Principal) (int, error) {
	if err := s.lineageOK(p, true); err != nil {
		return 0, err
	}
	people, err := s.lineage.LineageAshiqs(ctx)
	if err != nil {
		return 0, err
	}
	links, _, err := s.lineageLinks(ctx)
	if err != nil {
		return 0, err
	}
	for _, w := range CheckLineage(people, links) {
		if w.Bad {
			return 0, ValidationError{"lineage: not published, " + w.Kind}
		}
	}
	pins, err := s.lineage.LineagePins(ctx, false)
	if err != nil {
		return 0, err
	}
	live, err := s.lineage.LineagePins(ctx, true)
	if err != nil {
		return 0, err
	}
	state := LineageState{Links: []domain.Relation{}, Pins: pins}
	var put []domain.Relation
	var remove, drafts []string
	var touched []domain.Ref
	for _, l := range links {
		r := domain.Relation{ID: l.RelationID, Type: l.Type, From: domain.Ref{Kind: domain.KindAshiq, ID: l.From}, To: domain.Ref{Kind: domain.KindAshiq, ID: l.To},
			SourceID: l.SourceID, Status: l.Status, Note: l.Note, Page: l.Page, Years: l.Years}
		if r.ID == "" {
			// A changed link keeps its id, so the plain one may be taken.
			base := fmt.Sprintf("rel-%s-%s-%s-%s", l.From, l.Type, domain.KindAshiq, l.To)
			r.ID = base
			for k := 2; slices.ContainsFunc(links, func(o LineageLink) bool { return o.RelationID == r.ID }); k++ {
				r.ID = fmt.Sprintf("%s-%d", base, k)
			}
		}
		if l.State != LinkLive {
			drafts = append(drafts, l.ID)
			for _, ref := range []domain.Ref{r.From, r.To} {
				if !slices.Contains(touched, ref) {
					touched = append(touched, ref)
				}
			}
		}
		switch l.State {
		case LinkRemoved:
			remove = append(remove, r.ID)
			continue
		case LinkNew, LinkChanged:
			put = append(put, r)
		}
		state.Links = append(state.Links, r)
	}
	if len(drafts) == 0 && samePins(live, pins) {
		return 0, ValidationError{"lineage: nothing to publish"}
	}
	was := map[domain.Ref]ItemDoc{}
	for _, ref := range touched {
		if was[ref], err = s.content.Get(ctx, ref.Kind, ref.ID); err != nil {
			return 0, err
		}
	}
	n, err := s.lineage.PublishLineage(ctx, put, remove, drafts, touched, state, p.Email, s.now())
	if err != nil {
		return 0, err
	}
	diff := map[string]any{"put": []any{nil, put}, "removed": []any{remove, nil}, "pins": []any{len(live), len(pins)}}
	if err := s.auditLineage(ctx, p, "lineage_published", fmt.Sprint(n), diff); err != nil {
		return n, err
	}
	// The history of every ashiq has its links as well.
	for _, ref := range touched {
		old := was[ref]
		if err := s.snapshot(ctx, p, &old, ref.Kind, ref.ID, "relations_updated"); err != nil {
			return n, err
		}
	}
	return n, nil
}

// RestoreLineage makes drafts that bring the tree back to a version; the
// drafts that were there go. A publisher then looks and publishes.
func (s *Service) RestoreLineage(ctx context.Context, p Principal, n int) error {
	if err := s.lineageOK(p, true); err != nil {
		return err
	}
	v, err := s.lineage.LineageVersion(ctx, n)
	if err != nil {
		return err
	}
	links, _, err := s.lineageLinks(ctx)
	if err != nil {
		return err
	}
	for _, l := range links {
		if l.State != LinkLive {
			if err := s.lineage.DropLineageDraft(ctx, l.ID); err != nil {
				return err
			}
		}
	}
	rels, err := s.lineage.LineageRelations(ctx)
	if err != nil {
		return err
	}
	// By who is linked, not by id: a changed link keeps its id with others.
	key := func(r domain.Relation) string { return string(r.Type) + " " + r.From.ID + " " + r.To.ID }
	want := map[string]domain.Relation{}
	for _, r := range v.Links {
		want[key(r)] = r
	}
	put := func(l LineageLink, state string) error {
		l.ID, l.State, l.ActorEmail = "", state, p.Email
		_, err := s.lineage.PutLineageDraft(ctx, l, s.now())
		return err
	}
	for _, r := range rels {
		w, ok := want[key(r)]
		delete(want, key(r))
		w.ID = r.ID
		a, _ := json.Marshal(r)
		b, _ := json.Marshal(w)
		if !ok {
			err = put(linkOf(r), LinkRemoved)
		} else if string(a) != string(b) {
			err = put(linkOf(w), LinkChanged)
		}
		if err != nil {
			return err
		}
	}
	for _, r := range v.Links {
		if _, ok := want[key(r)]; !ok {
			continue
		}
		have, err := s.content.Exists(ctx, []domain.Ref{r.From, r.To})
		if err != nil {
			return err
		}
		if !have[r.From] || !have[r.To] {
			continue // somebody of that time is no longer here
		}
		l := linkOf(r)
		l.RelationID = ""
		if err := put(l, LinkNew); err != nil {
			return err
		}
	}
	people, err := s.lineage.LineageAshiqs(ctx)
	if err != nil {
		return err
	}
	pins := map[string]float64{}
	for _, a := range people {
		if row, ok := v.Pins[a.ID]; ok {
			pins[a.ID] = row
		}
	}
	if err := s.lineage.PutLineagePins(ctx, pins); err != nil {
		return err
	}
	return s.auditLineage(ctx, p, "lineage_restored", fmt.Sprint(n), nil)
}

// LivePins are the fixed rows the site draws, by ashiq id.
func (s *Service) LivePins(ctx context.Context) (map[string]float64, error) {
	if s == nil || s.lineage == nil {
		return map[string]float64{}, nil
	}
	return s.lineage.LineagePins(ctx, true)
}
