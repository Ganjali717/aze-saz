package httpapi

import (
	"net/http"
	"strconv"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
)

// inLanguage takes ?lang=en|ru off a public request and answers in that
// language where a translation is ready.
func inLanguage(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		langs, ok := q["lang"]
		if !ok {
			next.ServeHTTP(w, r)
			return
		}
		if len(langs) != 1 || (langs[0] != "az" && langs[0] != "en" && langs[0] != "ru") {
			writeError(w, http.StatusBadRequest, "bad_request", "lang: az, en or ru")
			return
		}
		q.Del("lang")
		r = r.Clone(service.WithLang(r.Context(), langs[0]))
		r.URL.RawQuery = q.Encode()
		next.ServeHTTP(w, r)
	})
}

func (a *api) cmsTranslations(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	q := r.URL.Query()
	offset, _ := strconv.Atoi(q.Get("offset"))
	page, err := a.cms.ListTranslations(r.Context(), p, domain.Kind(q.Get("kind")), q.Get("state"), offset)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, page)
}

func (a *api) cmsItemTranslations(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	list, err := a.cms.ItemTranslations(r.Context(), p, itemRef(r))
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": list, "fields": cms.TranslatedFields[domain.Kind(r.PathValue("kind"))]})
}

func (a *api) cmsSaveTranslation(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		Fields map[string]string `json:"fields"`
		Rich   domain.RichDocs   `json:"rich"`
		Status string            `json:"status"`
		// Base is updatedAt of the state the editor started from.
		Base *time.Time `json:"base"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	t, err := a.cms.SaveTranslation(r.Context(), p, itemRef(r), cms.Translation{Lang: r.PathValue("lang"), Fields: in.Fields, Rich: in.Rich, Status: in.Status}, in.Base)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, t)
}
