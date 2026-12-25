package postgres_test

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/color"
	"image/jpeg"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/cms/cmstest"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
)

// The team on PostgreSQL: an editor comes by a link with an app set up, a
// link works once, for the right person and for three days; a new phone needs
// the password and a new password the phone.
func TestTeam(t *testing.T) {
	svc, repo := cmsService(t)
	svc.SetTeamStore(repo)
	now := time.Date(2026, 12, 24, 10, 0, 0, 0, time.UTC)
	svc.SetClock(func() time.Time { return now })
	ctx := context.Background()
	const pw, ip = "uzun-parol-2026", "192.0.2.1"
	secret, err := cmstest.WithTOTP(ctx, svc, repo, "boss@test.az", pw, cms.RoleSuperAdmin)
	if err != nil {
		t.Fatal(err)
	}
	in, err := svc.Login(ctx, "boss@test.az", pw, auth.TOTPCode(secret, now), ip)
	if err != nil {
		t.Fatal(err)
	}
	boss := in.Principal
	code := func(s string) string {
		raw, err := auth.ParseSecret(s)
		if err != nil {
			t.Fatal(err)
		}
		return auth.TOTPCode(raw, now)
	}
	used := func(ctx context.Context, token, name, password, code string) error {
		_, err := svc.UseLink(ctx, token, name, password, code)
		return err
	}
	bad := func(what string, err error, want ...error) {
		t.Helper()
		var v cms.ValidationError
		for _, w := range want {
			if errors.Is(err, w) {
				return
			}
		}
		if len(want) > 0 || !errors.As(err, &v) {
			t.Errorf("%s: %v", what, err)
		}
	}

	// Inviting: super_admin only, a real address, not twice the same person.
	_, err = svc.NewLink(ctx, cms.Principal{Role: cms.RoleScienceEditor}, cms.LinkInvite, "a@test.az", "", cms.RoleContentEditor, "")
	bad("a science editor invites", err, cms.ErrForbidden)
	_, err = svc.NewLink(ctx, boss, cms.LinkInvite, "boss@test.az", "", cms.RoleContentEditor, "")
	bad("an account exists", err)
	old, err := svc.NewLink(ctx, boss, cms.LinkInvite, "nigar@test.az", "Nigar  M.", cms.RoleContentEditor, "")
	if err != nil {
		t.Fatal(err)
	}
	token, err := svc.NewLink(ctx, boss, cms.LinkInvite, "nigar@test.az", "Nigar  M.", cms.RoleContentEditor, "")
	if err != nil {
		t.Fatal(err)
	}
	_, err = svc.OpenLink(ctx, old)
	bad("the replaced link", err)
	if list, err := svc.Invites(ctx, boss); err != nil || len(list) != 1 || list[0].Name != "Nigar M." {
		t.Fatalf("%v %+v", err, list)
	}

	// Without the right code there is no account.
	bad("never opened", used(ctx, token, "", pw, "123456"))
	v, err := svc.OpenLink(ctx, token)
	if err != nil || v.Secret == "" || v.Email != "nigar@test.az" {
		t.Fatalf("%v %+v", err, v)
	}
	if again, _ := svc.OpenLink(ctx, token); again.Secret != v.Secret {
		t.Error("a reload changes the secret")
	}
	bad("short password", used(ctx, token, "", "qisa", code(v.Secret)))
	bad("wrong code", used(ctx, token, "", pw, "000000"), cms.ErrInvalidCredentials)
	if _, err := repo.UserByEmail(ctx, "nigar@test.az"); !errors.Is(err, cms.ErrNotFound) {
		t.Fatalf("an account without two-factor sign-in: %v", err)
	}
	if _, err := svc.UseLink(ctx, token, "Nigar Məmmədova", pw, code(v.Secret)); err != nil {
		t.Fatal(err)
	}
	bad("a second time", used(ctx, token, "", pw, code(v.Secret)))
	in, err = svc.Login(ctx, "nigar@test.az", pw, code(v.Secret), ip)
	if err != nil || in.Principal.Role != cms.RoleContentEditor {
		t.Fatalf("%v %+v", err, in.Principal)
	}
	nigar := in.Principal
	svc.NameSession(ctx, nigar, "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36")
	if people, err := svc.Editors(ctx, nigar); err != nil || len(people) != 2 || people[1].Name != "Nigar Məmmədova" {
		t.Fatalf("%v %+v", err, people)
	}

	// Her profile: a picture, the devices, the password.
	pic := image.NewRGBA(image.Rect(0, 0, 300, 200))
	pic.Set(5, 5, color.White)
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, pic, nil); err != nil {
		t.Fatal(err)
	}
	bad("not a picture", svc.SetAvatar(ctx, nigar, []byte("<svg onload=alert(1)>")))
	if err := svc.SetAvatar(ctx, nigar, append(buf.Bytes(), []byte("<script>")...)); err != nil {
		t.Fatal(err)
	}
	got, err := svc.Avatar(ctx, nigar.UserID)
	if err != nil || bytes.Contains(got, []byte("script")) {
		t.Fatalf("the file is not made anew: %v", err)
	}
	if _, err := svc.Avatar(ctx, "nobody"); !errors.Is(err, cms.ErrNotFound) {
		t.Errorf("%v", err)
	}
	now = now.Add(time.Minute)
	second, err := svc.Login(ctx, "nigar@test.az", pw, code(v.Secret), ip)
	if err != nil {
		t.Fatal(err)
	}
	me, err := svc.Me(ctx, nigar)
	if err != nil || len(me.Sessions) != 2 || !me.Avatar || !me.Sessions[1].Current || me.Sessions[1].Agent != "Chrome · Windows" {
		t.Fatalf("%v %+v", err, me)
	}
	if err := svc.EndSession(ctx, boss, me.Sessions[0].ID); !errors.Is(err, cms.ErrNotFound) {
		t.Errorf("somebody else's device: %v", err)
	}
	if err := svc.EndSession(ctx, nigar, me.Sessions[0].ID); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Authenticate(ctx, second.Token, ip); !errors.Is(err, cms.ErrNoSession) {
		t.Errorf("the ended device still works: %v", err)
	}
	const pw2 = "yeni-uzun-parol"
	bad("wrong old password", svc.ChangePassword(ctx, nigar, "yanlis-parol-1", pw2))
	if err := svc.ChangePassword(ctx, nigar, pw, pw2); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Authenticate(ctx, in.Token, ip); err != nil {
		t.Errorf("her own device is signed out: %v", err)
	}

	// A new phone: the link signs her out and asks for the password.
	token, err = svc.NewLink(ctx, boss, cms.LinkTOTP, "", "", "", nigar.UserID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Authenticate(ctx, in.Token, ip); !errors.Is(err, cms.ErrNoSession) {
		t.Errorf("signed in after the phone was lost: %v", err)
	}
	next, err := svc.OpenLink(ctx, token)
	if err != nil || next.Secret == v.Secret {
		t.Fatalf("%v", err)
	}
	bad("without the password", used(ctx, token, "", "tapmaca-parol", code(next.Secret)), cms.ErrInvalidCredentials)
	if _, err := svc.UseLink(ctx, token, "", pw2, code(next.Secret)); err != nil {
		t.Fatal(err)
	}
	now = now.Add(time.Minute)
	if _, err := svc.Login(ctx, "nigar@test.az", pw2, code(v.Secret), ip); !errors.Is(err, cms.ErrInvalidCredentials) {
		t.Errorf("the old phone still works: %v", err)
	}

	// A forgotten password: five wrong codes close the link.
	token, err = svc.NewLink(ctx, boss, cms.LinkPassword, "", "", "", nigar.UserID)
	if err != nil {
		t.Fatal(err)
	}
	for range 5 {
		bad("wrong code", used(ctx, token, "", pw, "000000"), cms.ErrInvalidCredentials)
	}
	bad("closed after five", used(ctx, token, "", pw, code(next.Secret)))
	token, _ = svc.NewLink(ctx, boss, cms.LinkPassword, "", "", "", nigar.UserID)
	now = now.Add(cms.LinkTTL)
	bad("expired", used(ctx, token, "", pw, code(next.Secret)))
}

// An entry with a file on PostgreSQL: the file with its state, the draft
// once, and the trash when it is refused.
func TestSubmissionDraft(t *testing.T) {
	svc, repo := cmsService(t)
	svc.SetHistory(repo)
	svc.SetTeamwork(repo)
	ctx := context.Background()
	uid, err := repo.CreateUser(ctx, "red@test.az", "$argon2id$x", []byte("x"), cms.RoleContentEditor)
	if err != nil {
		t.Fatal(err)
	}
	ed := cms.Principal{UserID: uid, Email: "red@test.az", Role: cms.RoleContentEditor}
	id, err := svc.Submit(ctx, cms.Submission{Form: cms.FormMaterial, Name: "Elçin", Email: "e@example.az", Subject: "Qədim foto", Message: "Kənd toyu", Consent: true})
	if err != nil {
		t.Fatal(err)
	}
	mediaID, err := svc.AttachFile(ctx, id, "toy 1960.jpg", media.TypeImage)
	if err != nil {
		t.Fatal(err)
	}
	doc, err := svc.DraftFromSubmission(ctx, ed, id, domain.KindArchive)
	if err != nil {
		t.Fatal(err)
	}
	inbox, err := svc.Submissions(ctx, ed, "", "qebul", first)
	list := inbox.Items
	if err != nil || len(list) != 1 || len(list[0].Files) != 1 || list[0].Files[0].MediaID != mediaID || list[0].Files[0].Kind != "image" || list[0].DraftID != doc.ID {
		t.Fatalf("%v %+v", err, list)
	}
	if err := svc.SetSubmissionStatus(ctx, ed, id, "redd"); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.Get(ctx, domain.KindMedia, mediaID); !errors.Is(err, cms.ErrNotFound) {
		t.Errorf("the file is still in the library: %v", err)
	}
}
