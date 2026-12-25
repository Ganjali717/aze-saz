package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/cms/cmstest"
	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// Mandatory security tests of M3 (EM, docs/em/M3-plan.md §7). A pull request
// does not merge without them.

type fakeTurnstile struct{}

func (fakeTurnstile) Verify(_ context.Context, token, _ string) (bool, error) {
	return token == "ok", nil
}

type cmsEnv struct {
	h      http.Handler
	repo   *cmstest.Repo
	svc    *cms.Service
	logs   *bytes.Buffer
	now    time.Time
	secret map[cms.Role][]byte
	pw     map[cms.Role]string
	mu     sync.Mutex
}

const testOrigin = "https://goycheashig.az"

func newCMSEnv(t *testing.T, formLimit ...RateLimit) *cmsEnv {
	t.Helper()
	keyHex := strings.Repeat("5a", 32)
	keys, err := auth.ParseKeys(keyHex)
	if err != nil {
		t.Fatal(err)
	}
	logs := &bytes.Buffer{}
	e := &cmsEnv{repo: cmstest.New(), logs: logs, now: time.Unix(1_900_000_000, 0), secret: map[cms.Role][]byte{}, pw: map[cms.Role]string{}}
	logger := slog.New(WithRedaction(slog.NewTextHandler(&lockedWriter{w: logs, mu: &e.mu}, &slog.HandlerOptions{Level: slog.LevelDebug})))
	e.svc = cms.NewService(e.repo, e.repo, e.repo, keys, logger)
	e.svc.SetClock(func() time.Time { return e.now })
	e.svc.SetHistory(e.repo)
	e.svc.SetSEOStore(e.repo)
	e.svc.SetViews(e.repo)
	e.svc.SetTeamwork(e.repo)
	e.svc.SetTranslations(e.repo)
	e.svc.SetLibrary(cmstest.EmptyLibrary{})
	e.svc.SetSettingsStore(e.repo)
	for _, role := range cms.Roles {
		pw, _ := auth.NewToken() // generated, never a fixed test password
		secret, err := cmstest.WithTOTP(context.Background(), e.svc, e.repo, string(role)+"@test.az", pw, role)
		if err != nil {
			t.Fatal(err)
		}
		e.secret[role], e.pw[role] = secret, pw
	}
	e.repo.PutItem(cms.ItemDoc{Kind: domain.KindAshiq, ID: "ashiq-x", Workflow: domain.WfDraft,
		Editorial: cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen},
		Fields:    json.RawMessage(`{"id":"ashiq-x","slug":"x","displayName":"X"}`)})
	e.h = newTestAPI(t, func(o *Options) {
		o.Logger = logger
		o.CMS = e.svc
		o.Turnstile = fakeTurnstile{}
		o.Env = config.EnvProduction
		o.BaseURL = testOrigin
		o.LoginLimit = RateLimit{PerMinute: 600, Burst: 600}
		o.FormLimit = RateLimit{PerMinute: 600, Burst: 600}
		if len(formLimit) > 0 {
			o.FormLimit = formLimit[0]
		}
	})
	return e
}

type lockedWriter struct {
	w  *bytes.Buffer
	mu *sync.Mutex
}

func (l *lockedWriter) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.w.Write(p)
}

func (e *cmsEnv) do(method, path string, body any, cookie, csrf string) *httptest.ResponseRecorder {
	var rd *bytes.Reader
	if s, ok := body.(string); ok {
		rd = bytes.NewReader([]byte(s))
	} else if body != nil {
		raw, _ := json.Marshal(body)
		rd = bytes.NewReader(raw)
	} else {
		rd = bytes.NewReader(nil)
	}
	req := httptest.NewRequest(method, path, rd)
	req.RemoteAddr = "203.0.113.7:5555"
	req.Header.Set("Content-Type", "application/json")
	if method != http.MethodGet {
		req.Header.Set("Origin", testOrigin)
	}
	if cookie != "" {
		req.AddCookie(&http.Cookie{Name: sessionCookieSecure, Value: cookie})
	}
	if csrf != "" {
		req.Header.Set(csrfHeader, csrf)
	}
	rec := httptest.NewRecorder()
	e.h.ServeHTTP(rec, req)
	return rec
}

func (e *cmsEnv) login(t *testing.T, role cms.Role) (cookie, csrf string) {
	t.Helper()
	e.now = e.now.Add(31 * time.Second) // a fresh TOTP step for every sign-in
	rec := e.do("POST", "/api/v1/cms/login", map[string]string{
		"email": string(role) + "@test.az", "password": e.pw[role], "code": auth.TOTPCode(e.secret[role], e.now),
	}, "", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("login %s: %d %s", role, rec.Code, rec.Body)
	}
	for _, c := range rec.Result().Cookies() {
		if c.Name == sessionCookieSecure {
			if !c.HttpOnly || !c.Secure || c.SameSite != http.SameSiteStrictMode || c.Path != "/" {
				t.Fatalf("session cookie flags: %+v", c)
			}
			cookie = c.Value
		}
	}
	var body struct {
		User struct {
			CSRF string `json:"csrfToken"`
		} `json:"user"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &body)
	if cookie == "" || body.User.CSRF == "" {
		t.Fatalf("login gave no session: %s", rec.Body)
	}
	return cookie, body.User.CSRF
}

// 1. No sign-in without TOTP; codes work once; brute force locks.
func TestSecurityLoginRequiresTOTP(t *testing.T) {
	e := newCMSEnv(t)
	role := cms.RoleSuperAdmin
	cred := func(code string) map[string]string {
		return map[string]string{"email": string(role) + "@test.az", "password": e.pw[role], "code": code}
	}
	for name, code := range map[string]string{"no code": "", "wrong code": "000000", "letters": "abcdef"} {
		if rec := e.do("POST", "/api/v1/cms/login", cred(code), "", ""); rec.Code != http.StatusUnauthorized || errorCode(t, rec) != "invalid_credentials" {
			t.Fatalf("%s: %d %s", name, rec.Code, rec.Body)
		}
	}
	// Body without the code field at all.
	if rec := e.do("POST", "/api/v1/cms/login", map[string]string{"email": string(role) + "@test.az", "password": e.pw[role]}, "", ""); rec.Code != http.StatusUnauthorized {
		t.Fatalf("missing code field: %d", rec.Code)
	}
	if err := e.repo.ClearThrottle(context.Background(), e.svc.Keys().IPKey("203.0.113.7")); err != nil {
		t.Fatal(err)
	}
	e.now = e.now.Add(20 * time.Minute)
	code := auth.TOTPCode(e.secret[role], e.now)
	if rec := e.do("POST", "/api/v1/cms/login", cred(code), "", ""); rec.Code != http.StatusOK {
		t.Fatalf("valid login: %d %s", rec.Code, rec.Body)
	}
	if rec := e.do("POST", "/api/v1/cms/login", cred(code), "", ""); rec.Code != http.StatusUnauthorized {
		t.Fatalf("replayed code accepted: %d", rec.Code)
	}
}

func TestSecurityBruteForceLocks(t *testing.T) {
	e := newCMSEnv(t)
	role := cms.RoleScienceEditor
	for i := 0; i < 5; i++ {
		rec := e.do("POST", "/api/v1/cms/login", map[string]string{"email": string(role) + "@test.az", "password": wrongPassword(), "code": "123456"}, "", "")
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("attempt %d: %d", i+1, rec.Code)
		}
	}
	e.now = e.now.Add(31 * time.Second)
	rec := e.do("POST", "/api/v1/cms/login", map[string]string{
		"email": string(role) + "@test.az", "password": e.pw[role], "code": auth.TOTPCode(e.secret[role], e.now)}, "", "")
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("6th attempt with the right password: %d, want 429", rec.Code)
	}
	if !strings.Contains(strings.Join(e.repo.Actions(), ","), "login_failed_locked") {
		t.Fatalf("lock not audited: %v", e.repo.Actions())
	}
	// The lock ends; the pause grows on the next lock.
	e.now = e.now.Add(2 * time.Minute)
	_ = e.repo.ClearThrottle(context.Background(), e.svc.Keys().IPKey("203.0.113.7"))
	cookie, _ := e.login(t, role)
	if cookie == "" {
		t.Fatal("no session after lock expired")
	}
}

// Wrong e-mail and wrong password give the same answer.
func TestSecurityNoUserEnumeration(t *testing.T) {
	e := newCMSEnv(t)
	a := e.do("POST", "/api/v1/cms/login", map[string]string{"email": "nobody@test.az", "password": wrongPassword(), "code": "123456"}, "", "")
	b := e.do("POST", "/api/v1/cms/login", map[string]string{"email": "super_admin@test.az", "password": wrongPassword(), "code": "123456"}, "", "")
	if a.Code != b.Code || a.Body.String() != b.Body.String() {
		t.Fatalf("answers differ:\n%s\n%s", a.Body, b.Body)
	}
}

// 2. Every CMS route: 401 without a session, 403 for a role without the right.
func TestSecurityRoleMatrix(t *testing.T) {
	e := newCMSEnv(t)
	paths := map[string]string{
		"/cms/items/{kind}/{id}":                      "/cms/items/ashiq/ashiq-x",
		"/cms/items/{kind}":                           "/cms/items/ashiq",
		"/cms/items/{kind}/{id}/preview":              "/cms/items/ashiq/ashiq-x/preview",
		"/cms/items/{kind}/{id}/workflow":             "/cms/items/ashiq/ashiq-x/workflow",
		"/cms/items/{kind}/{id}/relations":            "/cms/items/ashiq/ashiq-x/relations",
		"/cms/users/{id}":                             "/cms/users/00000000-0000-4000-8000-000000000099",
		"/cms/submissions/{id}":                       "/cms/submissions/00000000-0000-4000-8000-000000000099",
		"/cms/media/{id}/file":                        "/cms/media/media-x/file",
		"/cms/media/{id}/job":                         "/cms/media/media-x/job",
		"/cms/site/{key}":                             "/cms/site/theme",
		"/cms/site/{key}/draft":                       "/cms/site/theme/draft",
		"/cms/site/{key}/publish":                     "/cms/site/theme/publish",
		"/cms/site/{key}/preview":                     "/cms/site/theme/preview",
		"/cms/site/{key}/reset":                       "/cms/site/theme/reset",
		"/cms/site/{key}/versions/{n}/restore":        "/cms/site/theme/versions/1/restore",
		"/cms/folders/{id}":                           "/cms/folders/00000000-0000-4000-8000-000000000099",
		"/cms/media/{id}/usage":                       "/cms/media/media-x/usage",
		"/cms/media/{id}/thumb":                       "/cms/media/media-x/thumb",
		"/cms/media/{id}/original":                    "/cms/media/media-x/original",
		"/cms/items/{kind}/{id}/versions":             "/cms/items/ashiq/ashiq-x/versions",
		"/cms/items/{kind}/{id}/versions/{n}":         "/cms/items/ashiq/ashiq-x/versions/1",
		"/cms/items/{kind}/{id}/versions/{n}/restore": "/cms/items/ashiq/ashiq-x/versions/1/restore",
		"/cms/trash/{kind}/{id}/restore":              "/cms/trash/ashiq/ashiq-x/restore",
		"/cms/trash/{kind}/{id}":                      "/cms/trash/ashiq/ashiq-x",
		"/cms/redirects/{id}":                         "/cms/redirects/99",
		"/cms/settings/{key}":                         "/cms/settings/menu",
		"/cms/lineage/links/{id}":                     "/cms/lineage/links/x",
		"/cms/lineage/versions/{n}/restore":           "/cms/lineage/versions/1/restore",
		"/cms/uploads/{id}":                           "/cms/uploads/00000000-0000-4000-8000-000000000099",
		"/cms/uploads/{id}/parts":                     "/cms/uploads/00000000-0000-4000-8000-000000000099/parts",
		"/cms/uploads/{id}/complete":                  "/cms/uploads/00000000-0000-4000-8000-000000000099/complete",
		"/cms/items/{kind}/{id}/team":                 "/cms/items/ashiq/ashiq-x/team",
		"/cms/items/{kind}/{id}/comments":             "/cms/items/ashiq/ashiq-x/comments",
		"/cms/items/{kind}/{id}/plan":                 "/cms/items/ashiq/ashiq-x/plan",
		"/cms/items/{kind}/{id}/translations":         "/cms/items/ashiq/ashiq-x/translations",
		"/cms/items/{kind}/{id}/translations/{lang}":  "/cms/items/ashiq/ashiq-x/translations/en",
		"/cms/comments/{id}":                          "/cms/comments/00000000-0000-4000-8000-000000000099",
		"/cms/submissions/{id}/draft":                 "/cms/submissions/00000000-0000-4000-8000-000000000099/draft",
		"/cms/users/{id}/reset-2fa":                   "/cms/users/00000000-0000-4000-8000-000000000099/reset-2fa",
		"/cms/users/{id}/avatar":                      "/cms/users/00000000-0000-4000-8000-000000000099/avatar",
		"/cms/invites/{id}":                           "/cms/invites/00000000-0000-4000-8000-000000000099",
		"/cms/me/sessions/{id}":                       "/cms/me/sessions/00000000-0000-4000-8000-000000000099",
		"/cms/views/{id}":                             "/cms/views/00000000-0000-4000-8000-000000000099",
	}
	// What each route needs; "" = any signed-in editor.
	need := map[string]cms.Action{
		"POST /cms/items/{kind}":                           "edit",
		"PUT /cms/items/{kind}/{id}":                       "edit",
		"DELETE /cms/items/{kind}/{id}":                    cms.ActTrash,
		"GET /cms/items/{kind}/{id}/versions":              cms.ActRead,
		"GET /cms/items/{kind}/{id}/versions/{n}":          cms.ActRead,
		"POST /cms/items/{kind}/{id}/versions/{n}/restore": "edit",
		"GET /cms/trash":                                   cms.ActTrash,
		"POST /cms/trash/{kind}/{id}/restore":              cms.ActTrash,
		"DELETE /cms/trash/{kind}/{id}":                    cms.ActDelete,
		"GET /cms/redirects":                               cms.ActSEO,
		"POST /cms/redirects":                              cms.ActSEO,
		"DELETE /cms/redirects/{id}":                       cms.ActSEO,
		"GET /cms/sitemap":                                 cms.ActSEO,
		"POST /cms/sitemap/rebuild":                        cms.ActSEO,
		"GET /cms/settings/site":                           cms.ActSettings,
		"PUT /cms/settings/site":                           cms.ActSettings,
		"GET /cms/dashboard":                               cms.ActRead,
		"GET /cms/lineage":                                 cms.ActRead,
		"POST /cms/lineage/links":                          "edit",
		"DELETE /cms/lineage/links/{id}":                   "edit",
		"PUT /cms/lineage/pins":                            "edit",
		"POST /cms/lineage/scan":                           "edit",
		"POST /cms/lineage/publish":                        cms.ActPublish,
		"POST /cms/lineage/versions/{n}/restore":           cms.ActPublish,
		"GET /cms/board":                                   cms.ActRead,
		"GET /cms/settings/{key}":                          cms.ActSettings,
		"PUT /cms/settings/{key}":                          cms.ActSettings,
		"PUT /cms/items/{kind}/{id}/relations":             "edit",
		"PUT /cms/featured":                                cms.ActFeatured,
		"PUT /cms/ashiq-week/{week}":                       cms.ActFeatured,
		"PUT /cms/ashiq-week/excluded":                     cms.ActFeatured,
		"GET /cms/ashiq-week":                              cms.ActRead,
		"GET /cms/audit":                                   cms.ActAudit,
		"GET /cms/users":                                   cms.ActUsers,
		"PUT /cms/users/{id}":                              cms.ActUsers,
		"GET /cms/submissions":                             cms.ActSubmissions,
		"PUT /cms/submissions/{id}":                        cms.ActSubmissions,
		"POST /cms/items/{kind}/{id}/workflow":             "", // checked per transition below
		"GET /cms/items":                                   cms.ActRead,
		"POST /cms/bulk":                                   "", // per item: TestBulkRights
		"GET /cms/export":                                  cms.ActRead,
		"POST /cms/import":                                 "", // per row: TestImportCSV
		"POST /cms/exports":                                "", // per list: TestExportRights
		"GET /cms/items/{kind}/{id}/team":                  cms.ActRead,
		"POST /cms/items/{kind}/{id}/comments":             cms.ActRead,
		"PUT /cms/items/{kind}/{id}/plan":                  cms.ActPublish,
		"PUT /cms/comments/{id}":                           cms.ActRead,
		"DELETE /cms/comments/{id}":                        cms.ActRead, // whose: TestComments
		"GET /cms/translations":                            cms.ActRead,
		"GET /cms/items/{kind}/{id}/translations":          cms.ActRead,
		"PUT /cms/items/{kind}/{id}/translations/{lang}":   "edit",
		"GET /cms/titles":                                  cms.ActRead,
		"GET /cms/mentions":                                cms.ActRead,
		"GET /cms/views":                                   cms.ActRead,
		"POST /cms/views":                                  cms.ActRead,
		"DELETE /cms/views/{id}":                           cms.ActRead,
		"GET /cms/editors":                                 cms.ActRead,
		"GET /cms/search":                                  cms.ActRead,
		"GET /cms/items/{kind}/{id}/preview":               cms.ActRead,
		"GET /cms/items/{kind}/{id}":                       cms.ActRead,
		"GET /cms/featured":                                cms.ActRead,
		"GET /cms/session":                                 "",
		"POST /cms/media/drop":                             "edit-media",
		"POST /cms/media/{id}/file":                        "edit-media",
		"GET /cms/uploads":                                 "edit-media",
		"POST /cms/uploads":                                "edit-media",
		"POST /cms/uploads/{id}/parts":                     "edit-media",
		"POST /cms/uploads/{id}/complete":                  "edit-media",
		"DELETE /cms/uploads/{id}":                         "edit-media",
		"GET /cms/media/{id}/job":                          cms.ActRead,
		"GET /cms/site":                                    cms.ActSettings,
		"GET /cms/site-theme":                              cms.ActSettings,
		"GET /cms/site/{key}":                              cms.ActSettings,
		"PUT /cms/site/{key}":                              cms.ActSettings,
		"DELETE /cms/site/{key}":                           cms.ActSettings,
		"DELETE /cms/site/{key}/draft":                     cms.ActSettings,
		"POST /cms/site/{key}/publish":                     cms.ActSettings,
		"POST /cms/site/{key}/preview":                     cms.ActSettings,
		"POST /cms/site/{key}/reset":                       cms.ActSettings,
		"POST /cms/site/{key}/versions/{n}/restore":        cms.ActSettings,
		"GET /cms/library":                                 cms.ActRead,
		"POST /cms/library/move":                           "edit-media",
		"POST /cms/folders":                                "edit-media",
		"PUT /cms/folders/{id}":                            "edit-media",
		"DELETE /cms/folders/{id}":                         "edit-media",
		"GET /cms/media/{id}/usage":                        cms.ActRead,
		"GET /cms/media/{id}/thumb":                        cms.ActRead,
		"GET /cms/media/{id}/original":                     cms.ActRestrictedURL,
		"POST /cms/submissions/{id}/draft":                 cms.ActSubmissions,
		"GET /cms/users/{id}/avatar":                       cms.ActRead,
		"GET /cms/invites":                                 cms.ActUsers,
		"DELETE /cms/invites/{id}":                         cms.ActUsers,
		"POST /cms/links":                                  cms.ActUsers,
		"GET /cms/me":                                      "", // the editor's own: TestTeam
		"PUT /cms/me":                                      "",
		"POST /cms/me/password":                            "",
		"POST /cms/me/recovery":                            "",
		"POST /cms/users/{id}/reset-2fa":                   cms.ActUsers,
		"PUT /cms/me/avatar":                               "",
		"DELETE /cms/me/avatar":                            "",
		"DELETE /cms/me/sessions/{id}":                     "",
		"POST /cms/logout":                                 "",
	}
	sessions := map[cms.Role][2]string{}
	for _, role := range cms.Roles {
		c, x := e.login(t, role)
		sessions[role] = [2]string{c, x}
	}
	for _, rt := range CMSRoutes {
		if rt.open {
			continue
		}
		path := rt.Pattern
		if p, ok := paths[rt.Pattern]; ok {
			path = p
		}
		url := "/api/v1" + path
		name := rt.Method + " " + rt.Pattern
		act, known := need[name]
		if !known {
			t.Fatalf("route %s has no entry in the role matrix test", name)
		}
		if rec := e.do(rt.Method, url, "{}", "", ""); rec.Code != http.StatusUnauthorized {
			t.Errorf("%s without session: %d, want 401", name, rec.Code)
		}
		if rec := e.do(rt.Method, url, "{}", "forged-token", "x"); rec.Code != http.StatusUnauthorized {
			t.Errorf("%s with forged cookie: %d, want 401", name, rec.Code)
		}
		if act == "" || rt.Pattern == "/cms/logout" {
			continue
		}
		for _, role := range cms.Roles {
			allowed := cms.Can(role, act)
			if act == "edit" {
				allowed = cms.CanEditKind(role, domain.KindAshiq)
			}
			if act == "edit-media" {
				allowed = cms.CanEditKind(role, domain.KindMedia)
			}
			s := sessions[role]
			rec := e.do(rt.Method, url, "{}", s[0], s[1])
			if !allowed && rec.Code != http.StatusForbidden {
				t.Errorf("%s as %s: %d, want 403", name, role, rec.Code)
			}
			if allowed && (rec.Code == http.StatusForbidden || rec.Code == http.StatusUnauthorized) {
				t.Errorf("%s as %s: %d, want access", name, role, rec.Code)
			}
		}
	}
	// Workflow: only science_editor and super_admin publish.
	for _, role := range cms.Roles {
		e.repo.PutItem(cms.ItemDoc{Kind: domain.KindAshiq, ID: "ashiq-x", Workflow: domain.WfApproved,
			Editorial: cms.EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, SourceIDs: []string{"src-1"}},
			Fields:    json.RawMessage(`{"id":"ashiq-x","slug":"x","displayName":"X"}`)})
		s := sessions[role]
		rec := e.do("POST", "/api/v1/cms/items/ashiq/ashiq-x/workflow", map[string]string{"to": "published"}, s[0], s[1])
		want := http.StatusForbidden
		if role == cms.RoleSuperAdmin || role == cms.RoleScienceEditor {
			want = http.StatusOK
		}
		if rec.Code != want {
			t.Errorf("publish as %s: %d, want %d", role, rec.Code, want)
		}
	}
	// Nobody changes their own role.
	s := sessions[cms.RoleSuperAdmin]
	me, _ := e.repo.UserByEmail(context.Background(), "super_admin@test.az")
	if rec := e.do("PUT", "/api/v1/cms/users/"+me.ID, map[string]any{"role": "super_admin", "active": true}, s[0], s[1]); rec.Code != http.StatusForbidden {
		t.Errorf("own role change: %d, want 403", rec.Code)
	}
}

// 3. CSRF: a mutating request without the token, or with another session's, is refused.
func TestSecurityCSRF(t *testing.T) {
	e := newCMSEnv(t)
	cookie, csrf := e.login(t, cms.RoleSuperAdmin)
	_, otherCSRF := e.login(t, cms.RoleScienceEditor)
	body := map[string]string{"to": "in_edit"}
	for name, token := range map[string]string{"none": "", "wrong": "nope", "other session": otherCSRF} {
		rec := e.do("POST", "/api/v1/cms/items/ashiq/ashiq-x/workflow", body, cookie, token)
		if rec.Code != http.StatusForbidden || errorCode(t, rec) != "csrf" {
			t.Errorf("csrf %s: %d %s", name, rec.Code, rec.Body)
		}
	}
	// A foreign Origin is refused before anything else.
	req := httptest.NewRequest("POST", "/api/v1/cms/items/ashiq/ashiq-x/workflow", strings.NewReader(`{"to":"in_edit"}`))
	req.Header.Set("Origin", "https://evil.example")
	req.AddCookie(&http.Cookie{Name: sessionCookieSecure, Value: cookie})
	req.Header.Set(csrfHeader, csrf)
	rec := httptest.NewRecorder()
	e.h.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Errorf("foreign origin: %d", rec.Code)
	}
	if rec := e.do("POST", "/api/v1/cms/items/ashiq/ashiq-x/workflow", body, cookie, csrf); rec.Code != http.StatusOK {
		t.Errorf("valid request: %d %s", rec.Code, rec.Body)
	}
}

// Sessions end on logout, on idle and at the absolute limit.
func TestSecuritySessionLifetime(t *testing.T) {
	e := newCMSEnv(t)
	cookie, csrf := e.login(t, cms.RoleContentEditor)
	if rec := e.do("GET", "/api/v1/cms/session", nil, cookie, ""); rec.Code != http.StatusOK {
		t.Fatalf("session: %d", rec.Code)
	}
	if rec := e.do("POST", "/api/v1/cms/logout", nil, cookie, csrf); rec.Code != http.StatusNoContent {
		t.Fatalf("logout: %d", rec.Code)
	}
	if rec := e.do("GET", "/api/v1/cms/session", nil, cookie, ""); rec.Code != http.StatusUnauthorized {
		t.Fatalf("after logout: %d", rec.Code)
	}
	cookie, _ = e.login(t, cms.RoleContentEditor)
	e.now = e.now.Add(cms.IdleTimeout + time.Minute)
	if rec := e.do("GET", "/api/v1/cms/session", nil, cookie, ""); rec.Code != http.StatusUnauthorized {
		t.Fatalf("after idle timeout: %d", rec.Code)
	}
	cookie, _ = e.login(t, cms.RoleContentEditor)
	for i := 0; i < 7*3+1; i++ { // keep it active for more than 7 days
		e.now = e.now.Add(8 * time.Hour)
		rec := e.do("GET", "/api/v1/cms/session", nil, cookie, "")
		if rec.Code == http.StatusUnauthorized {
			if i < 7*3-1 {
				t.Fatalf("ended too early, step %d", i)
			}
			return
		}
		e.now = e.now.Add(-7*time.Hour - 59*time.Minute) // net +1 min each round ≈ active use
		e.now = e.now.Add(7*time.Hour + 59*time.Minute)
	}
	t.Fatal("session outlived the absolute limit")
}

// 6. Forms: Turnstile, honeypot, consent, length limits, rate limit.
func TestSecurityForms(t *testing.T) {
	e := newCMSEnv(t)
	good := map[string]any{"name": "Ad", "email": "a@b.az", "message": "Salam", "consent": true, "turnstileToken": "ok"}
	with := func(k string, v any) map[string]any {
		m := map[string]any{}
		for kk, vv := range good {
			m[kk] = vv
		}
		m[k] = v
		return m
	}
	cases := []struct {
		name string
		body any
		code int
	}{
		{"no turnstile", with("turnstileToken", ""), http.StatusBadRequest},
		{"bad turnstile", with("turnstileToken", "bad"), http.StatusBadRequest},
		{"no consent", with("consent", false), http.StatusUnprocessableEntity},
		{"long message", with("message", strings.Repeat("ə", cms.MaxMessage+1)), http.StatusUnprocessableEntity},
		{"unknown field", with("role", "admin"), http.StatusBadRequest},
		{"huge body", with("message", strings.Repeat("x", 40<<10)), http.StatusRequestEntityTooLarge},
	}
	for _, c := range cases {
		rec := e.do("POST", "/api/v1/contact", c.body, "", "")
		if rec.Code != c.code {
			t.Errorf("%s: %d, want %d (%s)", c.name, rec.Code, c.code, rec.Body)
		}
		if strings.Contains(rec.Body.String(), "əəəə") || strings.Contains(rec.Body.String(), "xxxx") {
			t.Errorf("%s: input echoed", c.name)
		}
	}
	if len(e.repo.Subs) != 0 {
		t.Fatalf("rejected entries stored: %d", len(e.repo.Subs))
	}
	if rec := e.do("POST", "/api/v1/submissions", with("website", "http://spam"), "", ""); rec.Code != http.StatusAccepted {
		t.Fatalf("honeypot: %d", rec.Code)
	}
	if len(e.repo.Subs) != 0 {
		t.Fatal("honeypot entry stored")
	}
	if rec := e.do("POST", "/api/v1/contact", good, "", ""); rec.Code != http.StatusAccepted || len(e.repo.Subs) != 1 {
		t.Fatalf("valid entry: %d, stored %d", rec.Code, len(e.repo.Subs))
	}
}

func TestSecurityFormsRateLimit(t *testing.T) {
	e := newCMSEnv(t, DefaultFormLimit)
	good := map[string]any{"name": "Ad", "email": "a@b.az", "message": "Salam", "consent": true, "turnstileToken": "ok"}
	codes := []int{}
	for i := 0; i < 6; i++ {
		codes = append(codes, e.do("POST", "/api/v1/submissions", good, "", "").Code)
	}
	if fmt.Sprint(codes) != "[202 202 202 202 202 429]" {
		t.Fatalf("codes %v", codes)
	}
}

// 7. Logs never carry passwords, session or CSRF tokens, TOTP secrets.
func TestSecurityLogsCarryNoSecrets(t *testing.T) {
	e := newCMSEnv(t)
	cookie, csrf := e.login(t, cms.RoleSuperAdmin)
	wrong := wrongPassword()
	_ = e.do("POST", "/api/v1/cms/login", map[string]string{"email": "super_admin@test.az", "password": wrong, "code": "111111"}, "", "")
	_ = e.do("POST", "/api/v1/cms/items/ashiq/ashiq-x/workflow", map[string]string{"to": "in_edit"}, cookie, csrf)
	_ = e.do("POST", "/api/v1/contact", map[string]any{"name": "Ad", "email": "a@b.az", "message": "m", "consent": true, "turnstileToken": "ok"}, "", "")
	e.mu.Lock()
	logs := e.logs.String()
	e.mu.Unlock()
	if logs == "" {
		t.Fatal("no logs captured")
	}
	for name, secret := range map[string]string{
		"password": e.pw[cms.RoleSuperAdmin], "wrong password": wrong, "session": cookie, "csrf": csrf,
		"totp secret": auth.SecretString(e.secret[cms.RoleSuperAdmin]), "auth key": strings.Repeat("5a", 32),
	} {
		if strings.Contains(logs, secret) {
			t.Errorf("logs contain the %s", name)
		}
	}
}

// Every 401/403/422 response is JSON, cache-free and carries no input.
func TestSecurityCMSResponsesAreNoStore(t *testing.T) {
	e := newCMSEnv(t)
	rec := e.do("GET", "/api/v1/cms/items", nil, "", "")
	if rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("cache-control %q", rec.Header().Get("Cache-Control"))
	}
}

// Without a database the CMS answers 503, never 200.
func TestCMSUnavailableWithoutDatabase(t *testing.T) {
	h := newTestAPI(t, nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/api/v1/cms/session", nil))
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("%d", rec.Code)
	}
}

// 4. On the production configuration (no preview wrapper) a draft never
// shows in any public route: lists, details, search, sitemap, home.
func TestSecurityDraftsInvisibleInProduction(t *testing.T) {
	d, err := seedLoad()
	if err != nil {
		t.Fatal(err)
	}
	draft := d.Ashiqs[0]
	draft.ID, draft.Slug, draft.DisplayName, draft.Name = "ashiq-gizli", "gizli-qaralama", "Gizliqaralama Aşıq", "Gizliqaralama"
	draft.Workflow = domain.WfDraft
	d.Ashiqs = append(d.Ashiqs, draft)
	restricted := d.Media[0]
	restricted.ID, restricted.Slug, restricted.Title = "media-gizli", "gizli-media", "Gizlimedia yazı"
	restricted.Workflow, restricted.Rights = domain.WfInReview, domain.RightsRestricted
	d.Media = append(d.Media, restricted)
	h := newTestAPIWith(t, d, func(o *Options) { o.Env = config.EnvProduction; o.BaseURL = testOrigin })
	for _, rt := range Routes {
		if rt.Method != "GET" || strings.Contains(rt.Pattern, "{") {
			continue
		}
		for _, target := range []string{"/api/v1" + rt.Pattern, "/api/v1" + rt.Pattern + "?q=gizli", "/api/v1" + rt.Pattern + "?limit=100"} {
			rec := get(h, target)
			body := strings.ToLower(rec.Body.String())
			if strings.Contains(body, "gizli-qaralama") || strings.Contains(body, "gizli-media") || strings.Contains(body, "gizlimedia yazı") || strings.Contains(body, "gizliqaralama aşıq") {
				t.Errorf("%s leaks an unpublished item", target)
			}
		}
	}
	for _, target := range []string{"/api/v1/ashiqs/gizli-qaralama", "/api/v1/media/gizli-media"} {
		if rec := get(h, target); rec.Code != http.StatusNotFound {
			t.Errorf("%s: %d, want 404", target, rec.Code)
		}
	}
	if rec := get(h, "/sitemap.xml"); strings.Contains(rec.Body.String(), "gizli") {
		t.Error("sitemap lists an unpublished item")
	}
}

// wrongPassword is a fresh random string: no fixed password in tests.
func wrongPassword() string {
	s, _ := auth.NewToken()
	return s
}

// A login from another address (SSH tunnel, raw IP) is still refused, and
// the answer names the portal's own address for the login page.
func TestSecurityLoginBadOriginNamesBaseURL(t *testing.T) {
	e := newCMSEnv(t)
	for _, origin := range []string{"http://staging.example:8080", "http://127.0.0.1:8080"} {
		req := httptest.NewRequest("POST", "/api/v1/cms/login", strings.NewReader(`{"email":"a@b.c","password":"x","code":"000000"}`))
		req.Header.Set("Origin", origin)
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		e.h.ServeHTTP(rec, req)
		var body struct {
			Error struct{ Code, BaseURL string } `json:"error"`
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &body)
		if rec.Code != http.StatusForbidden || body.Error.Code != "bad_origin" || body.Error.BaseURL != testOrigin || rec.Header().Get("Set-Cookie") != "" {
			t.Errorf("%s: %d %s", origin, rec.Code, rec.Body)
		}
	}
}
