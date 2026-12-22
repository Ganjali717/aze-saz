package cms_test

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
)

// Menu, footer and topbar documents are validated (labels without markup,
// site paths or https links only, sizes), stored, audited and published
// in /site.
func TestNavDocs(t *testing.T) {
	svc, ctx := settingsEnv(t)
	if _, err := svc.Doc(ctx, science, "menu"); !errors.Is(err, cms.ErrForbidden) {
		t.Fatalf("science editor: %v", err)
	}
	if _, err := svc.Doc(ctx, admin, "secrets"); !errors.Is(err, cms.ErrNotFound) {
		t.Fatalf("unknown key: %v", err)
	}
	st, err := svc.Doc(ctx, admin, "menu")
	if err != nil || string(st.Value) != `{}` {
		t.Fatalf("empty menu: %s %v", st.Value, err)
	}
	var ve cms.ValidationError
	for key, bad := range map[string]string{
		"menu":    `{"sections":[{"id":"Bad ID"}]}`,
		"footer":  `{"columns":[{"title":{"az":"<b>x</b>"},"links":[]}]}`,
		"topbar":  `{"links":[{"label":{"az":"X"},"to":"javascript:alert(1)"}]}`,
		"menu ":   `{"sections":[{"id":"a"},{"id":"a"}]}`,
		"footer ": `{"about":{"az":""}}`,
		"topbar ": `{"links":[],"extra":1}`,
	} {
		if _, err := svc.SetDoc(ctx, admin, strings.TrimSpace(key), json.RawMessage(bad)); !errors.As(err, &ve) {
			t.Errorf("%s accepted %s: %v", key, bad, err)
		}
	}
	menu := `{"sections":[{"id":"news","label":{"az":"Xəbərlər","en":" News ","ru":""}},{"id":"ashiqs","hide":["/ashiqlar/ustad-sagird"],"add":[{"label":{"az":"Ələsgər"},"to":"/ashiq/asiq-elesger"}]},{"id":"festival","label":{"az":"Festival"},"to":"https://festival.example.az"}]}`
	saved, err := svc.SetDoc(ctx, admin, "menu", json.RawMessage(menu))
	if err != nil {
		t.Fatal(err)
	}
	var back cms.MenuDoc
	if err := json.Unmarshal(saved.Value, &back); err != nil || *back.Sections[0].Label.EN != "News" || back.Sections[0].Label.RU != nil {
		t.Fatalf("not normalized: %s %v", saved.Value, err)
	}
	pub, err := svc.Public(ctx)
	if err != nil || !strings.Contains(string(pub.Extra["menu"]), "festival") {
		t.Fatalf("menu not public: %v %v", pub.Extra, err)
	}
	if _, ok := pub.Extra["site"]; ok {
		t.Fatal("site document duplicated in extra")
	}
}
