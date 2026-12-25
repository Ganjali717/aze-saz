package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
)

// Session cookie names: the __Host- prefix needs Secure, so plain-http
// development uses a prefix-free name (M3-plan §2).
const (
	sessionCookieSecure = "__Host-goyce_session"
	sessionCookieDev    = "goyce_session"
	csrfHeader          = "X-CSRF-Token"
)

// CMSRoute is one entry of the CMS route table (/api/v1/cms/...).
type CMSRoute struct {
	Method  string
	Pattern string
	// open routes need no session (sign-in only).
	open bool
	// rare: the strict limit of the public forms too.
	rare    bool
	handler func(*api, http.ResponseWriter, *http.Request, cms.Principal)
}

// CMSRoutes is the editorial API (docs/em/M3-plan.md §3). Every route except
// the sign-in requires a session; every mutating route requires the CSRF
// token. Permissions are checked in package cms.
var CMSRoutes = []CMSRoute{
	{Method: "POST", Pattern: "/cms/login", open: true, handler: (*api).cmsLogin},
	{Method: "POST", Pattern: "/cms/login/start", open: true, handler: (*api).cmsStartLogin},
	{Method: "POST", Pattern: "/cms/enrol/open", open: true, handler: (*api).cmsOpenEnrolment},
	{Method: "POST", Pattern: "/cms/enrol/confirm", open: true, handler: (*api).cmsConfirmEnrolment},
	{Method: "POST", Pattern: "/cms/reset/request", open: true, rare: true, handler: (*api).cmsRequestReset},
	{Method: "POST", Pattern: "/cms/reset/open", open: true, handler: (*api).cmsOpenReset},
	{Method: "POST", Pattern: "/cms/reset/use", open: true, handler: (*api).cmsUseReset},
	{Method: "POST", Pattern: "/cms/logout", handler: (*api).cmsLogout},
	{Method: "GET", Pattern: "/cms/session", handler: (*api).cmsSession},
	{Method: "GET", Pattern: "/cms/items", handler: (*api).cmsItems},
	{Method: "POST", Pattern: "/cms/bulk", handler: (*api).cmsBulk},
	{Method: "GET", Pattern: "/cms/export", handler: (*api).cmsExport},
	{Method: "POST", Pattern: "/cms/exports", handler: (*api).cmsExportList},
	{Method: "POST", Pattern: "/cms/import", handler: (*api).cmsImport},
	{Method: "GET", Pattern: "/cms/views", handler: (*api).cmsViews},
	{Method: "POST", Pattern: "/cms/views", handler: (*api).cmsAddView},
	{Method: "DELETE", Pattern: "/cms/views/{id}", handler: (*api).cmsDeleteView},
	{Method: "GET", Pattern: "/cms/editors", handler: (*api).cmsEditors},
	{Method: "GET", Pattern: "/cms/search", handler: (*api).cmsSearch},
	{Method: "POST", Pattern: "/cms/items/{kind}", handler: (*api).cmsCreate},
	{Method: "GET", Pattern: "/cms/items/{kind}/{id}", handler: (*api).cmsItem},
	{Method: "GET", Pattern: "/cms/items/{kind}/{id}/preview", handler: (*api).cmsPreview},
	{Method: "PUT", Pattern: "/cms/items/{kind}/{id}", handler: (*api).cmsSave},
	{Method: "DELETE", Pattern: "/cms/items/{kind}/{id}", handler: (*api).cmsDelete},
	{Method: "POST", Pattern: "/cms/items/{kind}/{id}/workflow", handler: (*api).cmsWorkflow},
	{Method: "PUT", Pattern: "/cms/items/{kind}/{id}/relations", handler: (*api).cmsRelations},
	{Method: "GET", Pattern: "/cms/items/{kind}/{id}/versions", handler: (*api).cmsVersions},
	{Method: "GET", Pattern: "/cms/items/{kind}/{id}/versions/{n}", handler: (*api).cmsVersion},
	{Method: "POST", Pattern: "/cms/items/{kind}/{id}/versions/{n}/restore", handler: (*api).cmsRestoreVersion},
	{Method: "GET", Pattern: "/cms/items/{kind}/{id}/team", handler: (*api).cmsTeam},
	{Method: "POST", Pattern: "/cms/items/{kind}/{id}/comments", handler: (*api).cmsAddComment},
	{Method: "PUT", Pattern: "/cms/items/{kind}/{id}/plan", handler: (*api).cmsPlan},
	{Method: "PUT", Pattern: "/cms/comments/{id}", handler: (*api).cmsResolveComment},
	{Method: "DELETE", Pattern: "/cms/comments/{id}", handler: (*api).cmsDeleteComment},
	{Method: "GET", Pattern: "/cms/translations", handler: (*api).cmsTranslations},
	{Method: "GET", Pattern: "/cms/items/{kind}/{id}/translations", handler: (*api).cmsItemTranslations},
	{Method: "PUT", Pattern: "/cms/items/{kind}/{id}/translations/{lang}", handler: (*api).cmsSaveTranslation},
	{Method: "GET", Pattern: "/cms/titles", handler: (*api).cmsTitles},
	{Method: "GET", Pattern: "/cms/mentions", handler: (*api).cmsMentions},
	{Method: "GET", Pattern: "/cms/trash", handler: (*api).cmsTrash},
	{Method: "POST", Pattern: "/cms/trash/{kind}/{id}/restore", handler: (*api).cmsRestoreTrash},
	{Method: "DELETE", Pattern: "/cms/trash/{kind}/{id}", handler: (*api).cmsPurge},
	{Method: "GET", Pattern: "/cms/redirects", handler: (*api).cmsRedirects},
	{Method: "POST", Pattern: "/cms/redirects", handler: (*api).cmsAddRedirect},
	{Method: "DELETE", Pattern: "/cms/redirects/{id}", handler: (*api).cmsDeleteRedirect},
	{Method: "GET", Pattern: "/cms/sitemap", handler: (*api).cmsSitemap},
	{Method: "POST", Pattern: "/cms/sitemap/rebuild", handler: (*api).cmsRebuildSitemap},
	{Method: "GET", Pattern: "/cms/settings/site", handler: (*api).cmsSiteSettings},
	{Method: "PUT", Pattern: "/cms/settings/site", handler: (*api).cmsSetSiteSettings},
	{Method: "GET", Pattern: "/cms/dashboard", handler: (*api).cmsDashboard},
	{Method: "GET", Pattern: "/cms/board", handler: (*api).cmsBoard},
	{Method: "GET", Pattern: "/cms/lineage", handler: (*api).cmsLineage},
	{Method: "POST", Pattern: "/cms/lineage/links", handler: (*api).cmsSaveLink},
	{Method: "DELETE", Pattern: "/cms/lineage/links/{id}", handler: (*api).cmsDropLink},
	{Method: "PUT", Pattern: "/cms/lineage/pins", handler: (*api).cmsSetPins},
	{Method: "POST", Pattern: "/cms/lineage/scan", handler: (*api).cmsScanLineage},
	{Method: "POST", Pattern: "/cms/lineage/publish", handler: (*api).cmsPublishLineage},
	{Method: "POST", Pattern: "/cms/lineage/versions/{n}/restore", handler: (*api).cmsRestoreLineage},
	{Method: "GET", Pattern: "/cms/settings/{key}", handler: (*api).cmsDoc},
	{Method: "PUT", Pattern: "/cms/settings/{key}", handler: (*api).cmsSetDoc},
	{Method: "GET", Pattern: "/cms/featured", handler: (*api).cmsFeatured},
	{Method: "PUT", Pattern: "/cms/featured", handler: (*api).cmsSetFeatured},
	{Method: "GET", Pattern: "/cms/ashiq-week", handler: (*api).cmsAshiqWeek},
	{Method: "PUT", Pattern: "/cms/ashiq-week/excluded", handler: (*api).cmsExcludeAshiqs},
	{Method: "PUT", Pattern: "/cms/ashiq-week/{week}", handler: (*api).cmsPinAshiqWeek},
	{Method: "GET", Pattern: "/cms/audit", handler: (*api).cmsAudit},
	{Method: "GET", Pattern: "/cms/users", handler: (*api).cmsUsers},
	{Method: "PUT", Pattern: "/cms/users/{id}", handler: (*api).cmsUpdateUser},
	{Method: "POST", Pattern: "/cms/users/{id}/reset-2fa", handler: (*api).cmsResetTOTP},
	{Method: "GET", Pattern: "/cms/users/{id}/avatar", handler: (*api).cmsAvatar},
	{Method: "GET", Pattern: "/cms/invites", handler: (*api).cmsInvites},
	{Method: "DELETE", Pattern: "/cms/invites/{id}", handler: (*api).cmsDropInvite},
	{Method: "POST", Pattern: "/cms/links", handler: (*api).cmsNewLink},
	{Method: "POST", Pattern: "/cms/link/open", open: true, handler: (*api).cmsOpenLink},
	{Method: "POST", Pattern: "/cms/link/use", open: true, handler: (*api).cmsUseLink},
	{Method: "GET", Pattern: "/cms/me", handler: (*api).cmsMe},
	{Method: "PUT", Pattern: "/cms/me", handler: (*api).cmsSetMe},
	{Method: "POST", Pattern: "/cms/me/recovery", handler: (*api).cmsRenewRecovery},
	{Method: "POST", Pattern: "/cms/me/password", handler: (*api).cmsMyPassword},
	{Method: "PUT", Pattern: "/cms/me/avatar", handler: (*api).cmsSetAvatar},
	{Method: "DELETE", Pattern: "/cms/me/avatar", handler: (*api).cmsDropAvatar},
	{Method: "DELETE", Pattern: "/cms/me/sessions/{id}", handler: (*api).cmsEndSession},
	{Method: "GET", Pattern: "/cms/submissions", handler: (*api).cmsSubmissions},
	{Method: "PUT", Pattern: "/cms/submissions/{id}", handler: (*api).cmsSetSubmission},
	{Method: "POST", Pattern: "/cms/submissions/{id}/draft", handler: (*api).cmsSubmissionDraft},
	{Method: "POST", Pattern: "/cms/media/drop", handler: (*api).cmsMediaDrop},
	{Method: "POST", Pattern: "/cms/media/{id}/file", handler: (*api).cmsMediaUpload},
	{Method: "GET", Pattern: "/cms/uploads", handler: (*api).cmsUploads},
	{Method: "POST", Pattern: "/cms/uploads", handler: (*api).cmsStartUpload},
	{Method: "POST", Pattern: "/cms/uploads/{id}/parts", handler: (*api).cmsUploadParts},
	{Method: "POST", Pattern: "/cms/uploads/{id}/complete", handler: (*api).cmsCompleteUpload},
	{Method: "DELETE", Pattern: "/cms/uploads/{id}", handler: (*api).cmsDropUpload},
	{Method: "GET", Pattern: "/cms/media/{id}/job", handler: (*api).cmsMediaJob},
	{Method: "GET", Pattern: "/cms/site", handler: (*api).cmsSiteDocs},
	{Method: "GET", Pattern: "/cms/site-theme", handler: (*api).cmsThemeRules},
	{Method: "GET", Pattern: "/cms/site/{key}", handler: (*api).cmsSiteDoc},
	{Method: "PUT", Pattern: "/cms/site/{key}", handler: (*api).cmsSaveSiteDraft},
	{Method: "DELETE", Pattern: "/cms/site/{key}", handler: (*api).cmsDeleteSitePage},
	{Method: "DELETE", Pattern: "/cms/site/{key}/draft", handler: (*api).cmsDropSiteDraft},
	{Method: "POST", Pattern: "/cms/site/{key}/publish", handler: (*api).cmsPublishSite},
	{Method: "POST", Pattern: "/cms/site/{key}/preview", handler: (*api).cmsPreviewSite},
	{Method: "POST", Pattern: "/cms/site/{key}/reset", handler: (*api).cmsResetSite},
	{Method: "POST", Pattern: "/cms/site/{key}/versions/{n}/restore", handler: (*api).cmsRestoreSite},
	{Method: "GET", Pattern: "/cms/library", handler: (*api).cmsLibrary},
	{Method: "POST", Pattern: "/cms/library/move", handler: (*api).cmsMoveToFolder},
	{Method: "POST", Pattern: "/cms/folders", handler: (*api).cmsAddFolder},
	{Method: "PUT", Pattern: "/cms/folders/{id}", handler: (*api).cmsRenameFolder},
	{Method: "DELETE", Pattern: "/cms/folders/{id}", handler: (*api).cmsDeleteFolder},
	{Method: "GET", Pattern: "/cms/media/{id}/usage", handler: (*api).cmsMediaUsage},
	{Method: "GET", Pattern: "/cms/media/{id}/thumb", handler: (*api).cmsMediaThumb},
	{Method: "GET", Pattern: "/cms/media/{id}/original", handler: (*api).cmsMediaPresign},
}

// DefaultLoginLimit is a coarse per-address limit in front of the
// account/address lockout in package cms.
var DefaultLoginLimit = RateLimit{PerMinute: 10, Burst: 10}

func (a *api) registerCMS() {
	loginLimiter := newLimiter(a.opts.Logger, a.opts.LoginLimit, a.opts.TrustedProxy)
	rareLimiter := newLimiter(a.opts.Logger, a.opts.FormLimit, a.opts.TrustedProxy) // letters: as rare as the public forms
	a.clientIP = loginLimiter.clientIP
	a.exportLimiter = newLimiter(a.opts.Logger, a.opts.ExportLimit, a.opts.TrustedProxy)
	a.exporting = make(chan struct{}, 2)
	for _, rt := range CMSRoutes {
		rt := rt
		var h http.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { a.cmsServe(rt, w, r) })
		if rt.rare {
			h = rareLimiter.middleware(h)
		}
		if rt.open {
			h = loginLimiter.middleware(h)
		}
		a.mux.Handle(rt.Method+" "+apiPrefix+rt.Pattern, noStore(h))
	}
}

func (a *api) cookieName() string {
	if a.secureCookies() {
		return sessionCookieSecure
	}
	return sessionCookieDev
}

// secureCookies is true everywhere except plain-http development.
func (a *api) secureCookies() bool {
	return a.opts.Env != config.EnvDevelopment
}

// originAllowed checks the Origin header of a mutating request: it must be
// the site itself or, in development, the local dev servers.
func (a *api) originAllowed(r *http.Request) bool {
	o := r.Header.Get("Origin")
	if o == "" {
		// Browsers send Origin on every cross-site and on same-site
		// non-GET fetches; its absence alone is not trusted for login.
		return r.Header.Get("Sec-Fetch-Site") != "cross-site"
	}
	if o == a.opts.BaseURL {
		return true
	}
	if a.opts.Env == config.EnvDevelopment {
		u, err := url.Parse(o)
		if err == nil && u.Scheme == "http" && (u.Hostname() == "localhost" || u.Hostname() == "127.0.0.1") {
			return true
		}
	}
	return false
}

func (a *api) cmsServe(rt CMSRoute, w http.ResponseWriter, r *http.Request) {
	if a.cms == nil {
		writeError(w, http.StatusServiceUnavailable, "cms_unavailable", "the CMS needs the database (DATABASE_URL)")
		return
	}
	mutating := r.Method != http.MethodGet && r.Method != http.MethodHead
	if mutating && !a.originAllowed(r) {
		writeBadOrigin(w, a.opts.BaseURL)
		return
	}
	if rt.open {
		rt.handler(a, w, r, cms.Principal{})
		return
	}
	var token string
	if c, err := r.Cookie(a.cookieName()); err == nil {
		token = c.Value
	}
	p, err := a.cms.Authenticate(r.Context(), token, a.clientIP(r))
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	if mutating && !p.CheckCSRF(r.Header.Get(csrfHeader)) {
		writeError(w, http.StatusForbidden, "csrf", "missing or invalid CSRF token")
		return
	}
	if !mutating {
		rt.handler(a, w, r, p)
		return
	}
	rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
	rt.handler(a, rec, r, p)
	if rec.status < 400 {
		a.contentChanged()
	}
}

// cmsFail maps CMS errors to responses; nothing internal reaches the client.
func (a *api) cmsFail(w http.ResponseWriter, r *http.Request, err error) {
	var ve cms.ValidationError
	switch {
	case errors.As(err, &ve):
		writeError(w, http.StatusUnprocessableEntity, "invalid", ve.Msg)
	case errors.Is(err, cms.ErrNoSession):
		http.SetCookie(w, a.expiredCookie())
		writeError(w, http.StatusUnauthorized, "unauthorized", "sign in required")
	case errors.Is(err, cms.ErrInvalidCredentials):
		writeError(w, http.StatusUnauthorized, "invalid_credentials", "e-mail, password or code is wrong")
	case errors.Is(err, cms.ErrLocked):
		w.Header().Set("Retry-After", "60")
		writeError(w, http.StatusTooManyRequests, "locked", "too many failed attempts, try again later")
	case errors.Is(err, cms.ErrForbidden):
		writeError(w, http.StatusForbidden, "forbidden", "your role does not allow this")
	case errors.Is(err, cms.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "no resource at "+r.URL.Path)
	case errors.Is(err, cms.ErrStale):
		writeError(w, http.StatusConflict, "stale", "the item was changed since you opened it")
	case errors.Is(err, cms.ErrConflict):
		writeError(w, http.StatusConflict, "conflict", "id or slug is already taken")
	case errors.Is(err, cms.ErrUnavailable):
		writeError(w, http.StatusServiceUnavailable, "cms_unavailable", "the CMS needs the database (DATABASE_URL)")
	default:
		a.opts.Logger.ErrorContext(r.Context(), "cms request failed", "path", r.URL.Path, "err", err)
		writeError(w, http.StatusInternalServerError, "internal", "internal server error")
	}
}

func (a *api) expiredCookie() *http.Cookie {
	return &http.Cookie{Name: a.cookieName(), Value: "", Path: "/", MaxAge: -1, HttpOnly: true, Secure: a.secureCookies(), SameSite: http.SameSiteStrictMode}
}

// decodeStrict reads a JSON body, refusing unknown fields and trailing data.
func decodeStrict(r *http.Request, v any) error {
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		var mbe *http.MaxBytesError
		if errors.As(err, &mbe) {
			return errTooLarge
		}
		return cms.ValidationError{Msg: "invalid JSON body"}
	}
	if dec.More() {
		return cms.ValidationError{Msg: "invalid JSON body"}
	}
	return nil
}

var errTooLarge = errors.New("request body too large")

func (a *api) bodyFail(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, errTooLarge) {
		writeError(w, http.StatusRequestEntityTooLarge, "too_large", "request body is too large")
		return
	}
	a.cmsFail(w, r, err)
}

type sessionBody struct {
	User      cms.Principal `json:"user"`
	ExpiresAt *time.Time    `json:"expiresAt,omitempty"`
}

func (a *api) cmsLogin(w http.ResponseWriter, r *http.Request, _ cms.Principal) {
	var in struct {
		Email    string `json:"email"`
		Password string `json:"password"`
		Code     string `json:"code"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	if len(in.Email) > 254 || len(in.Password) > 1024 || len(in.Code) > 16 {
		writeError(w, http.StatusUnauthorized, "invalid_credentials", "e-mail, password or code is wrong")
		return
	}
	res, err := a.cms.Login(r.Context(), strings.TrimSpace(in.Email), in.Password, in.Code, a.clientIP(r))
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	a.startSession(w, r, res)
	writeJSON(w, http.StatusOK, sessionBody{User: res.Principal, ExpiresAt: &res.Expires})
}

// startSession sets the cookie of a new session: a fresh token on every
// sign-in (rotation); the old cookie, if any, is replaced.
func (a *api) startSession(w http.ResponseWriter, r *http.Request, res cms.LoginResult) {
	a.cms.NameSession(r.Context(), res.Principal, r.UserAgent())
	http.SetCookie(w, &http.Cookie{
		Name: a.cookieName(), Value: res.Token, Path: "/", Expires: res.Expires,
		HttpOnly: true, Secure: a.secureCookies(), SameSite: http.SameSiteStrictMode,
	})
}

func (a *api) cmsLogout(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	if err := a.cms.Logout(r.Context(), p); err != nil {
		a.cmsFail(w, r, err)
		return
	}
	http.SetCookie(w, a.expiredCookie())
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) cmsSession(w http.ResponseWriter, _ *http.Request, p cms.Principal) {
	writeJSON(w, http.StatusOK, sessionBody{User: p})
}

// paging reads page and pageSize; false: the answer is written.
func (a *api) paging(w http.ResponseWriter, r *http.Request) (cms.Paging, bool) {
	pg, err := cms.PagingOf(r.URL.Query())
	if err != nil {
		a.cmsFail(w, r, err)
	}
	return pg, err == nil
}

func (a *api) cmsSearch(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	q := r.URL.Query()
	limit, _ := strconv.Atoi(q.Get("limit"))
	hits, err := a.cms.Search(r.Context(), p, q.Get("q"), limit)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": hits})
}

func (a *api) cmsItems(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	pg, ok := a.paging(w, r)
	if !ok {
		return
	}
	lp := cms.ListParamsOf(r.URL.Query())
	lp.Limit, lp.Offset = pg.Size, pg.Offset()
	page, err := a.cms.List(r.Context(), p, lp)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	if page.Items == nil {
		page.Items = []cms.ItemSummary{}
	}
	total := page.Counts[lp.Kind]
	if lp.Kind == "" {
		for _, n := range page.Counts {
			total += n
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": page.Items, "total": total, "page": pg.Page, "pageSize": pg.Size, "counts": page.Counts})
}

func (a *api) cmsBulk(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in cms.BulkRequest
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	res, err := a.cms.Bulk(r.Context(), p, in)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

// DefaultExportLimit is per user: a file reads a whole list.
var DefaultExportLimit = RateLimit{PerMinute: 6, Burst: 10}

// exportTime is enough for the longest list on a slow connection.
const exportTime = 5 * time.Minute

// cmsExportList: a list of the office as CSV, Excel or PDF, as its page shows
// it. Two at a time: a file of many rows is made in memory.
func (a *api) cmsExportList(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in cms.ExportRequest
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	if ok, wait := a.exportLimiter.allow(p.UserID); !ok {
		w.Header().Set("Retry-After", strconv.Itoa(int(wait.Seconds())+1))
		writeError(w, http.StatusTooManyRequests, "rate_limited", "too many exports, try again later")
		return
	}
	if err := http.NewResponseController(w).SetWriteDeadline(time.Now().Add(exportTime)); err != nil && !errors.Is(err, http.ErrNotSupported) {
		a.cmsFail(w, r, err)
		return
	}
	select {
	case a.exporting <- struct{}{}:
		defer func() { <-a.exporting }()
	case <-r.Context().Done():
		return
	}
	f, err := a.cms.Export(r.Context(), p, in)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	h := w.Header()
	h.Set("Content-Type", f.Mime)
	h.Set("Content-Length", strconv.Itoa(len(f.Data)))
	h.Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": f.Name}))
	h.Set("Cache-Control", "no-store")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("X-Rows", strconv.Itoa(f.Rows))
	_, _ = w.Write(f.Data)
}

// cmsExport: the list under the current filter as a CSV file; template=1
// gives the header only. The file is built first, so a fault is still an
// error answer and not half a file.
func (a *api) cmsExport(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	q := r.URL.Query()
	var buf bytes.Buffer
	if err := a.cms.ExportCSV(r.Context(), p, cms.ListParamsOf(q), q.Get("template") == "1", &buf); err != nil {
		a.cmsFail(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="materiallar.csv"`)
	_, _ = w.Write(buf.Bytes())
}

// cmsImport: a CSV file as the body. Without apply=1 it only reports.
func (a *api) cmsImport(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	file, err := io.ReadAll(r.Body)
	if err != nil {
		var mbe *http.MaxBytesError
		if errors.As(err, &mbe) {
			err = errTooLarge
		}
		a.bodyFail(w, r, err)
		return
	}
	q := r.URL.Query()
	from, _ := strconv.Atoi(q.Get("from"))
	to, _ := strconv.Atoi(q.Get("to"))
	rep, err := a.cms.ImportCSV(r.Context(), p, file, q.Get("apply") == "1", from, to)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, rep)
}

func (a *api) cmsViews(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	views, err := a.cms.ListViews(r.Context(), p)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": views})
}

func (a *api) cmsAddView(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		Name  string `json:"name"`
		Query string `json:"query"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	v, err := a.cms.SaveView(r.Context(), p, cms.View{Name: in.Name, Query: in.Query})
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, v)
}

func (a *api) cmsDeleteView(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	if err := a.cms.DeleteView(r.Context(), p, r.PathValue("id")); err != nil {
		a.cmsFail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// cmsEditors: who an item can be assigned to, and the tags in use (the
// filter menus of the list).
func (a *api) cmsEditors(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	people, err := a.cms.Editors(r.Context(), p)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	tags, err := a.cms.Tags(r.Context(), p)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"editors": people, "tags": tags})
}

func (a *api) cmsItem(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	doc, err := a.cms.Get(r.Context(), p, domain.Kind(r.PathValue("kind")), r.PathValue("id"))
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, doc)
}

// cmsPreview is the data of the item's public page, drafts included, for the
// live preview in the editor. Nothing of it leaves the CMS session.
func (a *api) cmsPreview(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	doc, err := a.cms.Get(r.Context(), p, domain.Kind(r.PathValue("kind")), r.PathValue("id"))
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	var f struct {
		Slug string `json:"slug"`
	}
	_ = json.Unmarshal(doc.Fields, &f) // stored fields are valid JSON
	view, err := a.catalog.Preview(r.Context(), doc.Kind, f.Slug)
	if errors.Is(err, service.ErrNotFound) {
		err = cms.ErrNotFound
	}
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, view)
}

// saveBody is what the editor sends in one save. seo absent (or null) keeps
// the stored overrides; an object replaces them, empty fields included.
type saveBody struct {
	Editorial cms.EditorialDoc `json:"editorial"`
	Fields    json.RawMessage  `json:"fields"`
	SEO       *cms.SEO         `json:"seo"`
	// Relations absent keeps them; a list replaces those starting here.
	Relations *[]domain.Relation `json:"relations"`
	// Incoming is the same for the relations of other items that end here.
	Incoming *[]domain.Relation `json:"incoming"`
	// Rev is the state the editor started from (ItemDoc.Rev): a save over a
	// newer one answers 409 "stale".
	Rev int64 `json:"rev"`
	// Auto: saved by the editor itself, not by a person.
	Auto bool `json:"auto"`
}

func (a *api) cmsSaveCommon(w http.ResponseWriter, r *http.Request, p cms.Principal, create bool) {
	var in saveBody
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	doc := cms.ItemDoc{Kind: domain.Kind(r.PathValue("kind")), ID: r.PathValue("id"), Editorial: in.Editorial, Fields: in.Fields, SEO: in.SEO, Rev: in.Rev}
	out, err := a.cms.SaveItem(r.Context(), p, cms.SaveInput{Doc: doc, Create: create, Relations: in.Relations, Incoming: in.Incoming, Auto: in.Auto})
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	status := http.StatusOK
	if create {
		status = http.StatusCreated
	}
	writeJSON(w, status, out)
}

func (a *api) cmsCreate(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	a.cmsSaveCommon(w, r, p, true)
}

func (a *api) cmsSave(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	a.cmsSaveCommon(w, r, p, false)
}

func (a *api) cmsDelete(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	if err := a.cms.Delete(r.Context(), p, domain.Kind(r.PathValue("kind")), r.PathValue("id")); err != nil {
		a.cmsFail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) cmsWorkflow(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		To domain.Workflow `json:"to"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	doc, err := a.cms.Transition(r.Context(), p, domain.Kind(r.PathValue("kind")), r.PathValue("id"), in.To)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, doc)
}

func (a *api) cmsRelations(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		Relations []domain.Relation `json:"relations"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	doc, err := a.cms.SetRelations(r.Context(), p, domain.Kind(r.PathValue("kind")), r.PathValue("id"), in.Relations)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, doc)
}

func (a *api) cmsFeatured(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	f, err := a.cms.Featured(r.Context(), p)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, f)
}

func (a *api) cmsSetFeatured(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in domain.Featured
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	f, err := a.cms.SetFeatured(r.Context(), p, in)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, f)
}

// cmsAshiqWeek shows «Həftənin aşığı»: this week and the next ones, as pinned
// or as the rotation goes on.
func (a *api) cmsAshiqWeek(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	if err := cms.Require(p, cms.ActRead); err != nil {
		a.cmsFail(w, r, err)
		return
	}
	plan, err := a.catalog.WeekPlan(r.Context(), 8)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, plan)
}

func (a *api) cmsPinAshiqWeek(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		// AshiqID "" gives the week back to the rotation.
		AshiqID string `json:"ashiqId"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	if err := a.cms.PinAshiqWeek(r.Context(), p, r.PathValue("week"), in.AshiqID); err != nil {
		a.cmsFail(w, r, err)
		return
	}
	a.cmsAshiqWeek(w, r, p)
}

func (a *api) cmsExcludeAshiqs(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		IDs []string `json:"ids"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	if err := a.cms.ExcludeFromWeeks(r.Context(), p, in.IDs); err != nil {
		a.cmsFail(w, r, err)
		return
	}
	a.cmsAshiqWeek(w, r, p)
}

func (a *api) cmsAudit(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	pg, ok := a.paging(w, r)
	if !ok {
		return
	}
	q := r.URL.Query()
	f := cms.AuditFilter{Kind: q.Get("kind"), ID: q.Get("id"), Actor: q.Get("actor"), Group: q.Get("group")}
	if v := q.Get("since"); v != "" {
		t, err := time.Parse(time.RFC3339, v)
		if err != nil {
			a.cmsFail(w, r, cms.ValidationError{Msg: "invalid query"})
			return
		}
		f.Since = &t
	}
	page, err := a.cms.AuditLog(r.Context(), p, f, pg)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, page)
}

func (a *api) cmsUsers(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	pg, ok := a.paging(w, r)
	if !ok {
		return
	}
	page, err := a.cms.Users(r.Context(), p, pg)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, page)
}

func (a *api) cmsUpdateUser(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		Role   cms.Role `json:"role"`
		Active bool     `json:"active"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	if err := a.cms.UpdateUser(r.Context(), p, r.PathValue("id"), in.Role, in.Active); err != nil {
		a.cmsFail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) cmsSubmissions(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	pg, ok := a.paging(w, r)
	if !ok {
		return
	}
	q := r.URL.Query()
	page, err := a.cms.Submissions(r.Context(), p, q.Get("form"), q.Get("status"), pg)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, page)
}

func (a *api) cmsSubmissionDraft(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		Kind domain.Kind `json:"kind"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	doc, err := a.cms.DraftFromSubmission(r.Context(), p, r.PathValue("id"), in.Kind)
	if err != nil {
		a.cmsFail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, doc)
}

func (a *api) cmsSetSubmission(w http.ResponseWriter, r *http.Request, p cms.Principal) {
	var in struct {
		Status string `json:"status"`
	}
	if err := decodeStrict(r, &in); err != nil {
		a.bodyFail(w, r, err)
		return
	}
	if err := a.cms.SetSubmissionStatus(r.Context(), p, r.PathValue("id"), in.Status); err != nil {
		a.cmsFail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
