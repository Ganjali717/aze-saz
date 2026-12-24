package cms_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

func settingsEnv(t *testing.T) (*cms.Service, context.Context) {
	t.Helper()
	svc, repo := histEnv(t)
	svc.SetSEOStore(repo)
	svc.SetSettingsStore(repo)
	return svc, context.Background()
}

// Only a super admin edits site settings; values are validated (no markup,
// no foreign links where a site path is meant) and audited.
func TestSiteSettings(t *testing.T) {
	svc, ctx := settingsEnv(t)
	if _, _, err := svc.SiteSettings(ctx, science); !errors.Is(err, cms.ErrForbidden) {
		t.Fatalf("science editor reads settings: %v", err)
	}
	var ve cms.ValidationError
	for _, bad := range []cms.SiteSettings{
		{Contacts: cms.Contacts{Email: str("not-mail")}},
		{Contacts: cms.Contacts{Phone: str("call me")}},
		{Contacts: cms.Contacts{Address: str("<b>x</b>")}},
		{Socials: []cms.Social{{Network: "myspace", URL: "https://myspace.com/x"}}},
		{Socials: []cms.Social{{Network: "facebook", URL: "javascript:alert(1)"}}},
		{Banner: cms.Banner{Active: true}},
		{Banner: cms.Banner{Active: true, Text: "x", Link: str("//evil.example")}},
		{Banner: cms.Banner{Text: "x", Level: "red"}},
		{Maintenance: cms.Maintenance{Message: str("<script>")}},
	} {
		if _, err := svc.SetSiteSettings(ctx, admin, bad); !errors.As(err, &ve) {
			t.Errorf("accepted %+v: %v", bad, err)
		}
	}
	in := cms.SiteSettings{
		Contacts: cms.Contacts{Email: str(" info@goycheashig.az "), Phone: str("+994 12 000 00 00"), Address: str("")},
		Socials:  []cms.Social{{Network: "youtube", URL: "https://youtube.com/@goyce"}},
		Banner:   cms.Banner{Active: true, Text: "Yeni səsyazmalar əlavə olundu", Link: str("/media")},
	}
	got, err := svc.SetSiteSettings(ctx, admin, in)
	if err != nil {
		t.Fatal(err)
	}
	if *got.Contacts.Email != "info@goycheashig.az" || got.Contacts.Address != nil || got.Banner.Level != "info" {
		t.Fatalf("not normalized: %+v", got)
	}
	back, st, err := svc.SiteSettings(ctx, admin)
	if err != nil || back.Socials[0].Network != "youtube" || st.ActorEmail != admin.Email {
		t.Fatalf("read back: %+v %+v %v", back, st, err)
	}
	pub, err := svc.Public(ctx)
	if err != nil || pub.Banner == nil || *pub.Contacts.Phone != "+994 12 000 00 00" {
		t.Fatalf("public: %+v %v", pub, err)
	}
	if on, _ := svc.Maintenance(ctx); on {
		t.Fatal("maintenance on by default")
	}
}

// The banner shows only while active and before its end; maintenance
// closes the site with its message.
func TestPublicBannerAndMaintenance(t *testing.T) {
	svc, ctx := settingsEnv(t)
	past := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	if _, err := svc.SetSiteSettings(ctx, admin, cms.SiteSettings{
		Banner:      cms.Banner{Active: true, Text: "Köhnə elan", Until: &past},
		Maintenance: cms.Maintenance{On: true, Message: str("Texniki işlər gedir")},
	}); err != nil {
		t.Fatal(err)
	}
	pub, err := svc.Public(ctx)
	if err != nil || pub.Banner != nil {
		t.Fatalf("expired banner shown: %+v %v", pub.Banner, err)
	}
	if on, msg := svc.Maintenance(ctx); !on || msg != "Texniki işlər gedir" {
		t.Fatalf("maintenance: %v %q", on, msg)
	}
	if _, err := svc.SetSiteSettings(ctx, admin, cms.SiteSettings{Banner: cms.Banner{Text: "Söndürülüb"}}); err != nil {
		t.Fatal(err)
	}
	if pub, _ = svc.Public(ctx); pub.Banner != nil {
		t.Fatal("inactive banner shown")
	}
	if on, _ := svc.Maintenance(ctx); on {
		t.Fatal("maintenance not lifted")
	}
}

// The dashboard counts items by workflow and shows each editor only what
// their role may see.
func TestDashboard(t *testing.T) {
	svc, ctx := settingsEnv(t)
	for _, s := range []string{"a", "b"} {
		if _, err := svc.Save(ctx, content, ashiq(s, s), true); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := svc.Transition(ctx, content, domain.KindAshiq, "ashiq-a", domain.WfInEdit); err != nil {
		t.Fatal(err)
	}
	d, err := svc.Dashboard(ctx, content)
	if err != nil {
		t.Fatal(err)
	}
	if d.Workflow[domain.WfDraft] != 1 || d.Workflow[domain.WfInEdit] != 1 || d.ByKind[domain.KindAshiq][domain.WfDraft] != 1 {
		t.Fatalf("counts: %+v", d)
	}
	if d.NewInbox == nil || d.Trash != nil || d.Redirects != nil || len(d.RecentAudit) != 0 {
		t.Fatalf("content editor sees: inbox=%v trash=%v redirects=%v audit=%d", d.NewInbox, d.Trash, d.Redirects, len(d.RecentAudit))
	}
	d, err = svc.Dashboard(ctx, admin)
	if err != nil || d.Trash == nil || d.Redirects == nil || len(d.RecentAudit) == 0 {
		t.Fatalf("admin dashboard: %+v %v", d, err)
	}
}

// The tunings of the playable saz: the defaults say they are not confirmed,
// wrong steps are refused, and what is saved is what the site gets.
func TestSazTunings(t *testing.T) {
	svc, ctx := settingsEnv(t)
	pub, err := svc.Public(ctx)
	if err != nil || len(pub.Saz.Tunings) != 3 || pub.Saz.Base != 57 {
		t.Fatalf("defaults: %+v %v", pub, err)
	}
	for _, x := range pub.Saz.Tunings {
		if x.Confirmed {
			t.Errorf("%s: a default cannot be confirmed", x.Name)
		}
	}
	one := func(name string, steps ...int) cms.SazTuning {
		x := cms.SazTuning{Name: name}
		copy(x.Steps[:], steps)
		return x
	}
	var ve cms.ValidationError
	for _, bad := range []cms.Saz{
		{Base: 20, Tunings: []cms.SazTuning{one("Ayaq")}},
		{Base: 90, Tunings: []cms.SazTuning{one("Ayaq")}},
		{Base: 57, Tunings: []cms.SazTuning{}},
		{Base: 57, Tunings: []cms.SazTuning{one(" ")}},
		{Base: 57, Tunings: []cms.SazTuning{one("Ayaq"), one("Ayaq")}},
		{Base: 57, Tunings: []cms.SazTuning{one("Ayaq", 0, -25, 0)}},
	} {
		if _, err := svc.SetSiteSettings(ctx, admin, cms.SiteSettings{Saz: bad}); !errors.As(err, &ve) {
			t.Errorf("accepted %+v: %v", bad, err)
		}
	}
	in := one("Baş pərdə", 0, -4, -9)
	in.Confirmed = true
	if _, err := svc.SetSiteSettings(ctx, admin, cms.SiteSettings{Saz: cms.Saz{Base: 60, Tunings: []cms.SazTuning{in}}}); err != nil {
		t.Fatal(err)
	}
	pub, err = svc.Public(ctx)
	if err != nil || pub.Saz.Base != 60 || len(pub.Saz.Tunings) != 1 || pub.Saz.Tunings[0] != in {
		t.Fatalf("public: %+v %v", pub.Saz, err)
	}
}
