package cms_test

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// Audit A-009: links in item fields are http(s) or site paths; javascript:
// and data: links are refused wherever they sit (top level, nested, lists).
func TestItemLinksAreSafe(t *testing.T) {
	ctx := context.Background()
	svc, _ := histEnv(t)
	doc := func(slug, extra string) cms.ItemDoc {
		return cms.ItemDoc{Kind: domain.KindMedia,
			Editorial: cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen},
			Fields:    json.RawMessage(`{"slug":"` + slug + `","title":"T","type":"Video","kind":"video"` + extra + `}`)}
	}
	bad := []string{
		`,"sourceUrl":"javascript:alert(document.cookie)"`,
		`,"licenseUrl":" JavaScript:alert(1)"`,
		`,"sourceUrl":"data:text/html,<script>alert(1)</script>"`,
		`,"sourceUrl":"//evil.example/x"`,
		`,"sourceUrl":"/\\evil.example"`,
		`,"sourceUrl":"vbscript:x"`,
		`,"meta":{"url":"javascript:x"}`,
		`,"sources":[{"url":"https://ok.example"},{"url":"javascript:x"}]`,
	}
	for i, extra := range bad {
		if _, err := svc.Save(ctx, admin, doc("bad-"+string(rune('a'+i)), extra), true); err == nil {
			t.Errorf("accepted %s", extra)
		}
	}
	good := []string{`,"sourceUrl":"https://commons.wikimedia.org/x"`, `,"licenseUrl":"http://creativecommons.org/licenses/by/4.0/"`, `,"sourceUrl":"/haqqinda/elaqe"`, `,"sourceUrl":""`}
	for i, extra := range good {
		if _, err := svc.Save(ctx, admin, doc("good-"+string(rune('a'+i)), extra), true); err != nil {
			t.Errorf("refused %s: %v", extra, err)
		}
	}
}
