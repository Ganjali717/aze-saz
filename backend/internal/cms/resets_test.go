package cms_test

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/mail"
)

type letters struct {
	mu   sync.Mutex
	sent []string // «to|subject|text»
	err  error
}

func (l *letters) Send(_ context.Context, x mail.Letter) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.sent = append(l.sent, x.To+"|"+x.Subject+"|"+x.Text)
	return l.err
}

var resetLink = regexp.MustCompile(`https://portal\.example/cms/reset#([\w-]{43})\b`)

func withMail(t *testing.T) (*fa, *letters) {
	f, box := newFA(t), &letters{}
	f.SetMail(box, "https://portal.example/")
	return f, box
}

// ask requests a link and returns its token, "" when no letter was sent.
func (f *fa) ask(box *letters, email string) string {
	f.t.Helper()
	before := len(box.sent)
	if err := f.RequestReset(context.Background(), email, faIP); err != nil {
		f.t.Fatal(err)
	}
	f.WaitMail()
	if len(box.sent) == before {
		return ""
	}
	m := resetLink.FindStringSubmatch(box.sent[len(box.sent)-1])
	if m == nil {
		f.t.Fatalf("no link in %q", box.sent[len(box.sent)-1])
	}
	return m[1]
}

func TestPasswordReset(t *testing.T) {
	f, box := withMail(t)
	ctx := context.Background()
	secret, codes := f.enrolled()
	in, err := f.Login(ctx, faEmail, faPW, codes[0], faIP)
	if err != nil {
		t.Fatal(err)
	}
	if token := f.ask(box, "yox@test.az"); token != "" {
		t.Error("a letter to a stranger")
	}
	old := f.ask(box, faEmail)
	token := f.ask(box, faEmail)
	if last := box.sent[len(box.sent)-1]; !strings.HasPrefix(last, faEmail+"|Göyçə Aşıq Məktəbi: yeni parol|Salam!") || strings.Contains(last, "Hello") || strings.Contains(last, "Здравствуйте") || !strings.HasSuffix(last, "\nhttps://portal.example\n") {
		t.Errorf("the letter: %s", last)
	}
	bad := func(what, token, pw, code string, want error) {
		t.Helper()
		_, err := f.UseReset(ctx, token, pw, code, faIP)
		if want != nil && !errors.Is(err, want) || want == nil && !errors.As(err, new(cms.ValidationError)) {
			t.Errorf("%s: %v", what, err)
		}
	}
	const pw2 = "tamam-yeni-parol"
	good := auth.TOTPCode(secret, f.now.Add(30*time.Second))
	bad("the link before the last", old, pw2, good, nil)
	bad("a made-up link", strings.Repeat("a", 43), pw2, good, nil)
	bad("a short password", token, "qisa", codes[1], nil)
	bad("a wrong code", token, pw2, "000000", cms.ErrInvalidCredentials)
	bad("no code", token, pw2, "", cms.ErrInvalidCredentials)
	if v, err := f.OpenReset(ctx, token); err != nil || v != (cms.ResetView{Email: faEmail, Code: true}) {
		t.Errorf("%+v %v", v, err)
	}
	if s, err := f.UseReset(ctx, token, pw2, good, faIP); err != nil || s.Token != "" {
		t.Fatalf("%+v %v", s, err)
	}
	bad("a second time", token, pw2, codes[1], nil)
	if _, err := f.Authenticate(ctx, in.Token, faIP); !errors.Is(err, cms.ErrNoSession) {
		t.Errorf("still signed in: %v", err)
	}
	if err := f.login(codes[1]); !errors.Is(err, cms.ErrInvalidCredentials) {
		t.Errorf("the old password: %v", err)
	}
	f.now = f.now.Add(time.Minute)
	if _, err := f.Login(ctx, faEmail, pw2, auth.TOTPCode(secret, f.now), faIP); err != nil {
		t.Errorf("the new password: %v", err)
	}
	if _, err := f.Login(ctx, faEmail, pw2, codes[1], faIP); err != nil {
		t.Errorf("the short password spent a recovery code: %v", err)
	}
	f.WaitMail()
	if last := box.sent[len(box.sent)-1]; !strings.Contains(last, "parolunuz dəyişdirildi") {
		t.Errorf("no notice: %s", last)
	}
	if f.action("password_reset") != 1 || f.action("password_reset_asked") != 2 || f.action("password_reset_failed") != 2 {
		t.Error("the journal is not complete")
	}
}

func TestResetLinkEnds(t *testing.T) {
	ctx := context.Background()
	open := func(f *fa, token string) bool {
		_, err := f.OpenReset(ctx, token)
		return err == nil
	}
	f, box := withMail(t)
	_, codes := f.enrolled()
	token := f.ask(box, faEmail)
	if f.now = f.now.Add(cms.ResetTTL - time.Second); !open(f, token) {
		t.Error("closed too early")
	}
	if f.now = f.now.Add(time.Second); open(f, token) {
		t.Error("open after 30 minutes")
	}
	token = f.ask(box, faEmail)
	if err := f.login(codes[0]); err != nil || open(f, token) {
		t.Errorf("open after a sign-in (%v)", err)
	}
	f.now = f.now.Add(2 * time.Hour)
	token = f.ask(box, faEmail)
	for range 5 {
		_, _ = f.UseReset(ctx, token, "tamam-yeni-parol", "000000", faIP)
	}
	if open(f, token) {
		t.Error("open after five wrong codes")
	}
	if f.ask(box, faEmail) == "" || f.ask(box, faEmail) == "" || f.ask(box, faEmail) != "" {
		t.Error("not three letters an hour")
	}
	f.now = f.now.Add(time.Hour)
	if f.ask(box, faEmail) == "" {
		t.Error("no letter an hour later")
	}
	if err := f.repo.UpdateUser(ctx, f.id, cms.RoleContentEditor, false); err != nil {
		t.Fatal(err)
	}
	f.now = f.now.Add(2 * time.Hour)
	if f.ask(box, faEmail) != "" {
		t.Error("a letter to a closed account")
	}
}

// Without an authenticator the new password leads to its set-up, not in.
func TestResetOfPendingAccount(t *testing.T) {
	f, box := withMail(t)
	ctx := context.Background()
	token := f.ask(box, faEmail)
	if v, err := f.OpenReset(ctx, token); err != nil || v.Code {
		t.Errorf("%+v %v", v, err)
	}
	s, err := f.UseReset(ctx, token, "tamam-yeni-parol", "", faIP)
	if err != nil || s.Token == "" {
		t.Fatalf("%+v %v", s, err)
	}
	if _, err := f.OpenEnrolment(ctx, s.Token); err != nil {
		t.Error(err)
	}
	if _, err := f.Authenticate(ctx, s.Token, faIP); !errors.Is(err, cms.ErrNoSession) {
		t.Errorf("signed in: %v", err)
	}
}

// A mail server that is down stops neither a reset by the admin nor the
// answer to a request.
func TestLettersThatFail(t *testing.T) {
	f, box := withMail(t)
	box.err = errors.New("down")
	f.enrolled()
	if err := f.ResetTOTP(context.Background(), nil, f.id); err != nil {
		t.Error(err)
	}
	if err := f.RequestReset(context.Background(), faEmail, faIP); err != nil {
		t.Error(err)
	}
	f.WaitMail()
	if len(box.sent) != 2 || !strings.Contains(box.sent[0]+box.sent[1], "iki mərhələli giriş sıfırlandı") {
		t.Errorf("%d letters", len(box.sent))
	}
	none := newFA(t)
	if err := none.RequestReset(context.Background(), faEmail, faIP); !errors.Is(err, cms.ErrUnavailable) || none.CanMail() {
		t.Errorf("without mail: %v", err)
	}
}

// verified is a service that sends to confirmed addresses only.
type verified struct{ letters }

func (*verified) OnlyVerified() bool { return true }

// A letter that Cloudflare does not take: the person asking gets the usual
// answer, the journal the reason, the head administrator a mark in «Komanda».
func TestUnverifiedAddress(t *testing.T) {
	ctx := context.Background()
	f := newFA(t)
	if f.MailVerified() {
		t.Error("without mail nothing is to be confirmed")
	}
	box := &verified{letters{err: mail.ErrUnverified}}
	f.SetMail(box, "https://portal.example/")
	if !f.MailVerified() {
		t.Error("the hint for new editors is off")
	}
	marked := func() bool {
		users, err := f.repo.ListUsers(ctx)
		if err != nil || len(users) != 1 {
			t.Fatalf("%d users, %v", len(users), err)
		}
		return users[0].MailUnverified
	}
	if marked() {
		t.Error("marked before any letter")
	}
	if f.ask(&box.letters, faEmail); !marked() || f.action("letter_unverified") != 1 || f.action("letter_sent") != 0 {
		t.Error("not marked, or not in the journal")
	}
	// Any other failure says nothing about the address.
	box.err = errors.New("mail: the Worker answered 502, failed")
	if f.ask(&box.letters, faEmail); !marked() || f.action("letter_failed") != 1 {
		t.Error("a failure of the service cleared the mark")
	}
	box.err = nil
	if f.ask(&box.letters, faEmail); marked() || f.action("letter_sent") != 1 {
		t.Error("confirmed meanwhile, still marked")
	}
	for _, e := range f.repo.AuditLog {
		if strings.HasPrefix(e.Action, "letter_") && (e.ActorEmail != "system" || e.EntityID == "" || e.Diff["letter"] != "reset") {
			t.Errorf("%+v", e)
		}
	}
}
