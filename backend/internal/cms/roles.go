// Package cms is the editorial back office (M3, docs/em/M3-plan.md): editor
// accounts, sessions, the role matrix, content editing with workflow and
// audit, and the inbox of public form submissions. Every permission is
// checked here, not in HTTP handlers or the UI (SECURITY.md §4).
package cms

import (
	"slices"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// Role of an editor.
type Role string

const (
	RoleSuperAdmin     Role = "super_admin"
	RoleScienceEditor  Role = "science_editor"
	RoleContentEditor  Role = "content_editor"
	RoleMediaArchivist Role = "media_archivist"
)

// Roles in order of power.
var Roles = []Role{RoleSuperAdmin, RoleScienceEditor, RoleContentEditor, RoleMediaArchivist}

// ValidRole reports whether r is a known role.
func ValidRole(r Role) bool { return slices.Contains(Roles, r) }

// Action is something an editor may be allowed to do.
type Action string

const (
	ActRead          Action = "read"           // CMS lists, items, drafts, featured (read)
	ActEdit          Action = "edit"           // create and save content, relations, draft→…→in_review
	ActPublish       Action = "publish"        // approve, publish, archive, send back
	ActDelete        Action = "delete"         // remove from the trash for good (hard delete)
	ActTrash         Action = "trash"          // move to the trash, list and restore it
	ActSEO           Action = "seo"            // redirects, sitemap rebuild
	ActSettings      Action = "settings"       // site settings, menus, home blocks, UI texts
	ActFeatured      Action = "featured"       // change the home page selection
	ActAudit         Action = "audit"          // read the audit log
	ActUsers         Action = "users"          // manage editors
	ActSubmissions   Action = "submissions"    // read and triage the inbox
	ActRestrictedURL Action = "restricted_url" // presigned URL of restricted media (M3.5)
)

// matrix is the role × action table of docs/em/M3-plan.md §4. Deny by default.
var matrix = map[Role][]Action{
	RoleSuperAdmin:     {ActRead, ActEdit, ActPublish, ActDelete, ActTrash, ActSEO, ActSettings, ActFeatured, ActAudit, ActUsers, ActSubmissions, ActRestrictedURL},
	RoleScienceEditor:  {ActRead, ActEdit, ActPublish, ActTrash, ActSEO, ActFeatured, ActAudit, ActSubmissions, ActRestrictedURL},
	RoleContentEditor:  {ActRead, ActEdit, ActSubmissions},
	RoleMediaArchivist: {ActRead, ActEdit, ActRestrictedURL},
}

// Can reports whether role may perform act.
func Can(role Role, act Action) bool { return slices.Contains(matrix[role], act) }

// CanEditKind narrows ActEdit: the media archivist edits media only.
func CanEditKind(role Role, kind domain.Kind) bool {
	if !Can(role, ActEdit) {
		return false
	}
	return role != RoleMediaArchivist || kind == domain.KindMedia
}

// transitions lists the allowed workflow moves and the action each needs.
var transitions = map[[2]domain.Workflow]Action{
	{domain.WfDraft, domain.WfInEdit}:       ActEdit,
	{domain.WfInEdit, domain.WfInReview}:    ActEdit,
	{domain.WfInReview, domain.WfApproved}:  ActPublish,
	{domain.WfApproved, domain.WfPublished}: ActPublish,
	{domain.WfPublished, domain.WfArchived}: ActPublish,
	{domain.WfArchived, domain.WfDraft}:     ActPublish,
	{domain.WfInEdit, domain.WfDraft}:       ActEdit,
	{domain.WfInReview, domain.WfDraft}:     ActPublish,
	{domain.WfApproved, domain.WfDraft}:     ActPublish,
	{domain.WfDraft, domain.WfArchived}:     ActPublish,
	{domain.WfInEdit, domain.WfArchived}:    ActPublish,
	{domain.WfInReview, domain.WfArchived}:  ActPublish,
	{domain.WfApproved, domain.WfArchived}:  ActPublish,
}

// TransitionAction returns the action a move needs, or false when the move
// is not allowed at all.
func TransitionAction(from, to domain.Workflow) (Action, bool) {
	a, ok := transitions[[2]domain.Workflow{from, to}]
	return a, ok
}

// NextStates lists the states role may move an item of kind to from wf.
func NextStates(role Role, kind domain.Kind, wf domain.Workflow) []domain.Workflow {
	var out []domain.Workflow
	for _, to := range domain.Workflows {
		a, ok := TransitionAction(wf, to)
		if !ok || !Can(role, a) || (a == ActEdit && !CanEditKind(role, kind)) {
			continue
		}
		out = append(out, to)
	}
	return out
}
