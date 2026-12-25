package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
	"github.com/Ganjali717/aze-saz/backend/internal/cms"
)

func cookieOf(rec *httptest.ResponseRecorder, name string) *http.Cookie {
	for _, c := range rec.Result().Cookies() {
		if c.Name == name {
			return c
		}
	}
	return nil
}

// The first sign-in over HTTP: the cookie of the set-up is as strict as that
// of a session, opens its two routes and nothing else, and no secret or code
// gets into the log.
func TestFirstLoginOverHTTP(t *testing.T) {
	e := newCMSEnv(t)
	const pw = "uzun-parol-2026"
	if err := e.svc.CreateUser(t.Context(), nil, "yeni@test.az", pw, cms.RoleContentEditor); err != nil {
		t.Fatal(err)
	}
	send := func(path string, body any, token, origin string) *httptest.ResponseRecorder {
		raw, _ := json.Marshal(body)
		req := httptest.NewRequest(http.MethodPost, "/api/v1"+path, strings.NewReader(string(raw)))
		req.RemoteAddr = "203.0.113.7:5555"
		req.Header.Set("Origin", origin)
		if token != "" {
			req.AddCookie(&http.Cookie{Name: enrolCookieSecure, Value: token}) // #nosec G124 -- a request cookie of the test
		}
		rec := httptest.NewRecorder()
		e.h.ServeHTTP(rec, req)
		return rec
	}
	same := ""
	for _, in := range []map[string]string{{"email": "yox@test.az", "password": pw}, {"email": "yeni@test.az", "password": "yanlis"}, {"email": "super_admin@test.az", "password": e.pw[cms.RoleSuperAdmin]}} {
		rec := send("/cms/login/start", in, "", testOrigin)
		if same == "" {
			same = rec.Body.String()
		}
		if rec.Code != http.StatusOK || rec.Body.String() != same || len(rec.Result().Cookies()) != 0 {
			t.Errorf("%v: %d %s", in, rec.Code, rec.Body)
		}
	}
	rec := send("/cms/login/start", map[string]string{"email": "yeni@test.az", "password": pw}, "", testOrigin)
	c := cookieOf(rec, enrolCookieSecure)
	if c == nil || !c.HttpOnly || !c.Secure || c.SameSite != http.SameSiteStrictMode || c.Path != "/" || c.Domain != "" || time.Until(c.Expires) == 0 {
		t.Fatalf("cookie %+v, answer %d %s", c, rec.Code, rec.Body)
	}
	for _, name := range []string{sessionCookieSecure, enrolCookieSecure} {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/cms/session", nil)
		req.AddCookie(&http.Cookie{Name: name, Value: c.Value}) // #nosec G124 -- a request cookie of the test
		rec := httptest.NewRecorder()
		if e.h.ServeHTTP(rec, req); rec.Code != http.StatusUnauthorized {
			t.Errorf("the set-up as %s opens the CMS: %d", name, rec.Code)
		}
	}
	if rec := send("/cms/enrol/open", nil, c.Value, "https://evil.example"); rec.Code != http.StatusForbidden {
		t.Errorf("from another site: %d", rec.Code)
	}
	if rec := send("/cms/enrol/open", nil, "", testOrigin); rec.Code != http.StatusUnauthorized {
		t.Errorf("without the cookie: %d", rec.Code)
	}
	var v cms.EnrolView
	if rec := send("/cms/enrol/open", nil, c.Value, testOrigin); rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &v) != nil || rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("open: %d %s", rec.Code, rec.Body)
	}
	if rec := send("/cms/enrol/confirm", map[string]string{"code": "000000"}, c.Value, testOrigin); rec.Code != http.StatusUnauthorized || len(rec.Result().Cookies()) != 0 {
		t.Errorf("wrong code: %d", rec.Code)
	}
	secret, err := auth.ParseSecret(v.Secret)
	if err != nil {
		t.Fatal(err)
	}
	rec = send("/cms/enrol/confirm", map[string]string{"code": auth.TOTPCode(secret, e.now)}, c.Value, testOrigin)
	var done struct {
		User          struct{ Email string }
		RecoveryCodes []string
	}
	session, gone := cookieOf(rec, sessionCookieSecure), cookieOf(rec, enrolCookieSecure)
	if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &done) != nil || done.User.Email != "yeni@test.az" || len(done.RecoveryCodes) != cms.RecoveryCodes ||
		session == nil || gone == nil || gone.MaxAge >= 0 {
		t.Fatalf("confirm: %d %s", rec.Code, rec.Body)
	}
	if rec := e.do(http.MethodGet, "/api/v1/cms/session", nil, session.Value, ""); rec.Code != http.StatusOK {
		t.Errorf("the session: %d", rec.Code)
	}
	for _, s := range append(done.RecoveryCodes, v.Secret, c.Value, pw) {
		if strings.Contains(e.logs.String(), s) {
			t.Errorf("%.4s… is in the log", s)
		}
	}
}
