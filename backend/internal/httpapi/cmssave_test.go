package httpapi

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
)

// TestSaveBodyWithSEO: the editor sends {editorial, fields, seo} in one
// save. The strict decoder did not know seo and refused every save with
// 422 (EM 23.12, P0).
func TestSaveBodyWithSEO(t *testing.T) {
	e := newCMSEnv(t)
	c, x := e.login(t, cms.RoleSuperAdmin)
	var rev int64
	last := ""
	body := func(seo string) string {
		return `{"editorial":{"sourceStatus":"checking","rights":"unknown","editorNote":null,"sourceIds":[],"isSample":false},
			"fields":{"slug":"yeni","title":"Yeni"},"rev":` + strconv.FormatInt(rev, 10) + seo + `}`
	}
	send := func(method, path, seo string, want int) cms.ItemDoc {
		t.Helper()
		rec := e.do(method, path, body(seo), c, x)
		last = rec.Body.String()
		if rec.Code != want {
			t.Fatalf("%s %s: %d %s", method, seo, rec.Code, rec.Body)
		}
		var d cms.ItemDoc
		_ = json.Unmarshal(rec.Body.Bytes(), &d)
		if d.Rev > 0 {
			rev = d.Rev
		}
		return d
	}
	const list, item = "/api/v1/cms/items/news", "/api/v1/cms/items/news/news-yeni"
	full := `,"seo":{"title":"Başlıq","description":"Təsvir","ogImage":"/assets/og.jpg","noindex":true}`
	check := func(d cms.ItemDoc) {
		t.Helper()
		if s := d.SEO; s == nil || s.Title == nil || *s.Title != "Başlıq" || s.Description == nil || *s.Description != "Təsvir" ||
			s.OGImage == nil || *s.OGImage != "/assets/og.jpg" || !s.NoIndex {
			t.Fatalf("seo %+v", d.SEO)
		}
	}
	check(send("POST", list, full, http.StatusCreated))
	check(send("GET", item, "", http.StatusOK))
	check(send("PUT", item, "", http.StatusOK)) // not sent: unchanged
	check(send("PUT", item, `,"seo":null`, http.StatusOK))
	send("PUT", item, `,"seo":{"ogImage":"javascript:alert(1)"}`, http.StatusUnprocessableEntity)
	send("PUT", item, `,"seo":{"titel":"x"}`, http.StatusUnprocessableEntity) // still strict
	check(send("GET", item, "", http.StatusOK))
	if d := send("PUT", item, `,"seo":{"title":null,"description":null,"ogImage":null,"noindex":false}`, http.StatusOK); d.SEO != nil {
		t.Fatalf("seo not cleared: %+v", d.SEO)
	}

	// A save from an older state is refused with its own code; without a
	// state it is not accepted at all.
	rev--
	send("PUT", item, "", http.StatusConflict)
	if !strings.Contains(last, `"code":"stale"`) {
		t.Errorf("answer %s", last)
	}
	rev = 0
	send("PUT", item, "", http.StatusUnprocessableEntity)
}
