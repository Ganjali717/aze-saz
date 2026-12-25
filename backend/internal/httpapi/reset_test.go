package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/mail"
)

type mailbox struct {
	mu   sync.Mutex
	last string
	n    int
}

func (m *mailbox) Send(_ context.Context, x mail.Letter) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.last, m.n = x.Text, m.n+1
	return nil
}

func TestPasswordResetOverHTTP(t *testing.T) {
	e := newCMSEnv(t, RateLimit{PerMinute: 1, Burst: 4})
	ask := func(email, captcha string) (int, string) {
		rec := e.do(http.MethodPost, "/api/v1/cms/reset/request", map[string]string{"email": email, "turnstileToken": captcha}, "", "")
		e.svc.WaitMail()
		return rec.Code, rec.Body.String()
	}
	var conf struct{ PasswordReset bool }
	config := func() bool {
		_ = json.Unmarshal(e.do(http.MethodGet, "/api/v1/config", nil, "", "").Body.Bytes(), &conf)
		return conf.PasswordReset
	}
	if code, _ := ask("super_admin@test.az", "ok"); code != http.StatusServiceUnavailable || config() {
		t.Errorf("without mail: %d", code)
	}
	box := &mailbox{}
	e.svc.SetMail(box, testOrigin)
	if !config() {
		t.Error("the site is not told that letters work")
	}
	if code, _ := ask("super_admin@test.az", "bad"); code != http.StatusBadRequest || box.n != 0 {
		t.Errorf("without the anti-spam check: %d", code)
	}
	code1, body1 := ask("yox@test.az", "ok")
	code2, body2 := ask("super_admin@test.az", "ok")
	if code1 != http.StatusAccepted || code1 != code2 || body1 != body2 || box.n != 1 {
		t.Errorf("%d %s / %d %s, %d letters", code1, body1, code2, body2, box.n)
	}
	if code, _ := ask("super_admin@test.az", "ok"); code != http.StatusTooManyRequests {
		t.Errorf("the fifth request in a row: %d", code)
	}
	token := regexp.MustCompile(`/cms/reset#([\w-]+)`).FindStringSubmatch(box.last)[1]
	use := func(token, pw, code string) int {
		return e.do(http.MethodPost, "/api/v1/cms/reset/use", map[string]string{"token": token, "password": pw, "code": code}, "", "").Code
	}
	const pw = "tamam-yeni-parol"
	good := auth.TOTPCode(e.secret[cms.RoleSuperAdmin], e.now)
	if code := use("yanlis", pw, good); code != http.StatusUnprocessableEntity {
		t.Errorf("a wrong link: %d", code)
	}
	if code := use(token, pw, "000000"); code != http.StatusUnauthorized {
		t.Errorf("a wrong code: %d", code)
	}
	if code := use(token, pw, good); code != http.StatusOK {
		t.Errorf("the right one: %d", code)
	}
	for _, s := range []string{token, pw, "super_admin@test.az"} {
		if strings.Contains(e.logs.String(), s) {
			t.Errorf("%.5s… is in the log", s)
		}
	}
}
