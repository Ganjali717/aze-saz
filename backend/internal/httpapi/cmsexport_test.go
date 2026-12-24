package httpapi

import (
	"mime"
	"net/http"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
)

// A role gets a file of the lists it may open, and of no other.
func TestExportRights(t *testing.T) {
	e := newCMSEnv(t)
	need := map[string]cms.Action{"material": cms.ActRead, "media": cms.ActRead, "tercume": "", "zibil": cms.ActTrash, "muraciet": cms.ActSubmissions, "komanda": cms.ActUsers, "yonlendirme": cms.ActSEO, "audit": cms.ActAudit}
	for _, role := range cms.Roles {
		cookie, csrf := e.login(t, role)
		for list, act := range need {
			rec := e.do("POST", "/api/v1/cms/exports", map[string]any{"list": list, "format": "csv"}, cookie, csrf)
			if act == "" {
				page := e.do("GET", "/api/v1/cms/translations", nil, cookie, "")
				if (page.Code == http.StatusOK) != (rec.Code == http.StatusOK) {
					t.Errorf("%s %s: the page %d, the file %d", role, list, page.Code, rec.Code)
				}
				continue
			}
			want := http.StatusForbidden
			if cms.Can(role, act) {
				want = http.StatusOK
			}
			if rec.Code != want {
				t.Errorf("%s %s: %d, want %d: %s", role, list, rec.Code, want, rec.Body)
			}
			if want != http.StatusOK && strings.Contains(rec.Header().Get("Content-Disposition"), "attachment") {
				t.Errorf("%s %s: a file with a refusal", role, list)
			}
		}
	}
}

func TestExportFileAndLimits(t *testing.T) {
	e := newCMSEnv(t)
	cookie, csrf := e.login(t, cms.RoleSuperAdmin)
	ask := func(body any) (int, string, http.Header) {
		rec := e.do("POST", "/api/v1/cms/exports", body, cookie, csrf)
		return rec.Code, rec.Body.String(), rec.Header()
	}
	day := e.now.UTC().Add(4 * 60 * 60 * 1e9).Format("2006-01-02")
	for format, x := range map[string][3]string{
		"csv":  {"text/csv; charset=utf-8", ".csv", "\ufeffMaterial,"},
		"csv;": {"text/csv; charset=utf-8", ".csv", "\ufeffMaterial;"},
		"xlsx": {"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".xlsx", "PK"},
		"pdf":  {"application/pdf", ".pdf", "%PDF-"},
	} {
		code, body, h := ask(map[string]any{"list": "material", "format": format})
		if code != http.StatusOK || h.Get("Content-Type") != x[0] || !strings.HasPrefix(body, x[2]) || h.Get("Cache-Control") != "no-store" || h.Get("X-Rows") != "1" {
			t.Errorf("%s: %d %v %.80q", format, code, h, body)
		}
		_, params, err := mime.ParseMediaType(h.Get("Content-Disposition"))
		if err != nil || params["filename"] != "goyce-materiallar-"+day+x[1] {
			t.Errorf("%s: the name %v, %v", format, params, err)
		}
	}
	for _, body := range []any{
		map[string]any{"list": "sessions", "format": "csv"},
		map[string]any{"list": "material", "format": "doc"},
		map[string]any{"list": "material", "format": "csv", "filter": "%zz"},
		map[string]any{"list": "material", "format": "csv", "filter": "workflow=x"},
		map[string]any{"list": "audit", "format": "csv", "filter": "since=dünən"},
	} {
		if code, _, _ := ask(body); code != http.StatusUnprocessableEntity && code != http.StatusBadRequest {
			t.Errorf("%v: %d", body, code)
		}
	}
	// Without the token of the session nothing is made.
	if rec := e.do("POST", "/api/v1/cms/exports", map[string]any{"list": "material", "format": "csv"}, cookie, ""); rec.Code != http.StatusForbidden {
		t.Errorf("without a CSRF token: %d", rec.Code)
	}
	// Ten in a row, then a pause; another user is not kept waiting.
	last := 0
	for range 4 {
		var h http.Header
		last, _, h = ask(map[string]any{"list": "material", "format": "csv"})
		if last == http.StatusTooManyRequests && h.Get("Retry-After") == "" {
			t.Error("no Retry-After")
		}
	}
	if last != http.StatusTooManyRequests {
		t.Errorf("no limit: %d", last)
	}
	cookie, csrf = e.login(t, cms.RoleScienceEditor)
	if code, body, _ := ask(map[string]any{"list": "material", "format": "csv"}); code != http.StatusOK {
		t.Errorf("another user: %d %s", code, body)
	}
}
