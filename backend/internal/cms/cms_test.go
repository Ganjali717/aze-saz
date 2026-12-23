package cms_test

import (
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

func TestReadyToPublish(t *testing.T) {
	ok := cms.ItemDoc{Kind: domain.KindAshiq, Fields: []byte(`{"displayName":"A","title":"A"}`), Editorial: cms.EditorialDoc{Rights: domain.RightsOpen, SourceIDs: []string{"s"}}}
	if err := cms.ReadyToPublish(ok); err != nil {
		t.Fatal(err)
	}
	noSrc := ok
	noSrc.Editorial.SourceIDs = nil
	unknown := ok
	unknown.Editorial.Rights = domain.RightsUnknown
	for name, d := range map[string]cms.ItemDoc{"no source": noSrc, "rights unknown": unknown} {
		if cms.ReadyToPublish(d) == nil {
			t.Errorf("%s: published", name)
		}
	}
	page := noSrc
	page.Kind = domain.KindPage
	if err := cms.ReadyToPublish(page); err != nil {
		t.Errorf("page without sources: %v", err)
	}
}

func TestMatrix(t *testing.T) {
	if !cms.Can(cms.RoleSuperAdmin, cms.ActUsers) || cms.Can(cms.RoleScienceEditor, cms.ActUsers) {
		t.Fatal("users")
	}
	if cms.Can(cms.RoleContentEditor, cms.ActPublish) || cms.Can(cms.RoleMediaArchivist, cms.ActPublish) {
		t.Fatal("publish")
	}
	if cms.CanEditKind(cms.RoleMediaArchivist, domain.KindAshiq) || !cms.CanEditKind(cms.RoleMediaArchivist, domain.KindMedia) {
		t.Fatal("media archivist")
	}
	if _, ok := cms.TransitionAction(domain.WfDraft, domain.WfPublished); ok {
		t.Fatal("draft → published allowed")
	}
	got := cms.NextStates(cms.RoleContentEditor, domain.KindAshiq, domain.WfInReview)
	if len(got) != 0 {
		t.Fatalf("content editor from in_review: %v", got)
	}
}
