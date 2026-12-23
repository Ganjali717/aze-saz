// Package domain holds the portal's content model (ARCHITECTURE §4). It has no
// dependencies on storage, HTTP or any framework: adapters depend on it.
//
// Unknown facts are nil pointers and serialise as JSON null; the UI shows
// "Məlumat yoxdur — elmi redaksiya ilə doldurulacaq" for them. Nothing is
// invented to fill a gap.
package domain

import (
	"encoding/json"
	"time"
)

// Workflow is the editorial lifecycle of every content item (TZ §12).
type Workflow string

const (
	WfDraft     Workflow = "draft"
	WfInEdit    Workflow = "in_edit"
	WfInReview  Workflow = "in_review"
	WfApproved  Workflow = "approved"
	WfPublished Workflow = "published"
	WfArchived  Workflow = "archived"
)

// Workflows lists the workflow states in lifecycle order.
var Workflows = []Workflow{WfDraft, WfInEdit, WfInReview, WfApproved, WfPublished, WfArchived}

// SourceStatus says how reliable a fact or a relation is (TZ §9, §14).
type SourceStatus string

const (
	SrcConfirmed SourceStatus = "confirmed"
	SrcChecking  SourceStatus = "checking"
	SrcOral      SourceStatus = "oral"
	SrcDisputed  SourceStatus = "disputed"
)

// SourceStatuses lists every source status.
var SourceStatuses = []SourceStatus{SrcConfirmed, SrcChecking, SrcOral, SrcDisputed}

// Rights controls what the public may see, stream or download (TZ §15).
type Rights string

const (
	RightsOpen         Rights = "open"
	RightsPortalOnly   Rights = "portal_only"
	RightsAbstractOpen Rights = "abstract_open" // metadata and abstract public, full text not
	RightsRestricted   Rights = "restricted"
	RightsPending      Rights = "pending"
	RightsUnknown      Rights = "unknown"
	RightsBiblioOnly   Rights = "biblio_only"
)

// AllRights lists every rights status.
var AllRights = []Rights{
	RightsOpen, RightsPortalOnly, RightsAbstractOpen, RightsRestricted,
	RightsPending, RightsUnknown, RightsBiblioOnly,
}

// RichDocs holds the formatted version of long text fields by field name: a
// checked ProseMirror document (cms/richtext.go). Lists leave it out, detail
// views carry it as "rich".
type RichDocs map[string]json.RawMessage

// Editorial is the envelope every content item carries.
type Editorial struct {
	Workflow     Workflow     `json:"-"`
	SourceStatus SourceStatus `json:"sourceStatus"`
	Rights       Rights       `json:"rights"`
	SourceIDs    []string     `json:"-"`
	EditorNote   *string      `json:"-"`
	Unknown      []string     `json:"-"` // dates marked «naməlum»
	Rich         RichDocs     `json:"-"` // formatted versions of long texts
	Rev          int64        `json:"-"` // number of this state, +1 with every write
	IsSample     bool         `json:"isSample"`
	UpdatedAt    time.Time    `json:"updatedAt"`
	// IsDraft is set by the stores on read for an unpublished item. Only the
	// preview of development and staging returns such items (badge
	// «Yoxlanılır»); production never sees them.
	IsDraft bool `json:"isDraft,omitempty"`
}

// MarkDraft sets IsDraft from the workflow. Stores call it on read.
func (e *Editorial) MarkDraft() { e.IsDraft = e.Workflow != WfPublished }

// Published reports whether the item is visible on the public portal.
func (e Editorial) Published() bool { return e.Workflow == WfPublished }

// Kind names a content type; it is also the CMS route segment (/cms/{kind}).
type Kind string

const (
	KindAshiq       Kind = "ashiq"
	KindHava        Kind = "hava"
	KindPoem        Kind = "poem"
	KindPublication Kind = "publication"
	KindMedia       Kind = "media"
	KindNotation    Kind = "notation"
	KindPlace       Kind = "place"
	KindSource      Kind = "source"
	KindNews        Kind = "news"
	KindLesson      Kind = "lesson"
	KindArchive     Kind = "archive"
	KindPage        Kind = "page"
	KindInstrument  Kind = "instrument"
	KindGlossary    Kind = "glossary"
	KindImage       Kind = "image"
)

// Ref points at one content item.
type Ref struct {
	Kind Kind   `json:"kind"`
	ID   string `json:"id"`
}
