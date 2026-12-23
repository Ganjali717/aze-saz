package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

type uploadEnv struct {
	*cmsEnv
	srv    *httptest.Server
	dir    string
	queued map[string]string
}

// newUploadEnv is a real server with short limits for ordinary requests.
func newUploadEnv(t *testing.T) *uploadEnv {
	t.Helper()
	u := &uploadEnv{cmsEnv: newCMSEnv(t), dir: t.TempDir(), queued: map[string]string{}}
	u.h = newTestAPI(t, func(o *Options) {
		o.Logger = slog.New(slog.NewTextHandler(io.Discard, nil))
		o.CMS, o.Env, o.BaseURL = u.svc, config.EnvProduction, testOrigin
		o.LoginLimit = RateLimit{PerMinute: 600, Burst: 600}
		o.Media = &MediaOptions{Quarantine: u.dir,
			Enqueue: func(_ context.Context, id, name, orig string) error { u.queued[id] = name + " " + orig; return nil },
			Job:     func(context.Context, string) (any, error) { return map[string]any{}, nil }}
	})
	u.srv = httptest.NewUnstartedServer(u.h)
	u.srv.Config.ReadTimeout, u.srv.Config.WriteTimeout = 300*time.Millisecond, 300*time.Millisecond
	u.srv.Start()
	t.Cleanup(u.srv.Close)
	return u
}

// send uploads content in two halves with a pause between them.
func (u *uploadEnv) send(t *testing.T, path, name string, content []byte, pause time.Duration, cookie, csrf string) (int, []byte) {
	t.Helper()
	pr, pw := io.Pipe()
	mw := multipart.NewWriter(pw)
	go func() {
		part, _ := mw.CreateFormFile("file", name)
		half := len(content) / 2
		_, _ = part.Write(content[:half])
		time.Sleep(pause)
		_, _ = part.Write(content[half:])
		_ = mw.Close()
		_ = pw.Close()
	}()
	req, _ := http.NewRequestWithContext(context.Background(), http.MethodPost, u.srv.URL+"/api/v1"+path, pr)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	req.Header.Set("Origin", testOrigin)
	req.Header.Set(csrfHeader, csrf)
	req.AddCookie(&http.Cookie{Name: sessionCookieSecure, Value: cookie}) // #nosec G124 -- a request cookie of the test
	res, err := u.srv.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = res.Body.Close() }()
	body, _ := io.ReadAll(res.Body)
	return res.StatusCode, body
}

// A file dropped on «Yeni material» becomes a draft of the right kind; one
// that is not allowed leaves neither a draft nor a file.
func TestMediaDrop(t *testing.T) {
	u := newUploadEnv(t)
	cookie, csrf := u.login(t, cms.RoleMediaArchivist)
	for i, tc := range []struct {
		name, content, kind, title string
	}{
		{"Saz_səsi 1983.mp3", "ID3 audio", "audio", "Saz səsi 1983"},
		{"kitab.pdf", "%PDF-1.7 text", "document", "kitab"},
		{"kitab.pdf", "%PDF-1.7 other", "document", "kitab"},
		// The name lies, the content does not.
		{"video.mp3", "\x89PNG\r\n\x1a\n....", "image", "video"},
		{"???.png", "\x89PNG\r\n\x1a\n....", "image", "???"},
	} {
		code, body := u.send(t, "/cms/media/drop", tc.name, []byte(tc.content), 0, cookie, csrf)
		var doc struct {
			ID, Kind, Workflow string
			Editorial          struct{ Rights string }
			Fields             struct{ Title, Kind, Slug string }
		}
		if code != http.StatusCreated || json.Unmarshal(body, &doc) != nil {
			t.Fatalf("%d %s: %d %s", i, tc.name, code, body)
		}
		if doc.Fields.Kind != tc.kind || doc.Fields.Title != tc.title || doc.Workflow != "draft" || doc.Editorial.Rights != "unknown" || u.queued[doc.ID] == "" {
			t.Errorf("%s: %+v, queued %q", tc.name, doc, u.queued[doc.ID])
		}
	}
	page, err := u.svc.List(context.Background(), cms.Principal{Role: cms.RoleSuperAdmin}, cms.ListParams{Kind: domain.KindMedia})
	if err != nil || len(page.Items) != 5 {
		t.Fatalf("%v %d drafts", err, len(page.Items))
	}
	if code, body := u.send(t, "/cms/media/drop", "a.mp3", []byte("MZ a program"), 0, cookie, csrf); code != http.StatusUnprocessableEntity {
		t.Errorf("a program: %d %s", code, body)
	}
	page, _ = u.svc.List(context.Background(), cms.Principal{Role: cms.RoleSuperAdmin}, cms.ListParams{Kind: domain.KindMedia})
	files, _ := os.ReadDir(u.dir)
	if len(page.Items) != 5 || len(files) != 5 {
		t.Errorf("after a refused file: %d drafts, %d files", len(page.Items), len(files))
	}
}

// An upload may take longer than the limit of an ordinary request (30 s in
// production cut every large file).
func TestSlowUploadIsNotCut(t *testing.T) {
	u := newUploadEnv(t)
	cookie, csrf := u.login(t, cms.RoleSuperAdmin)
	content := append([]byte("ID3"), bytes.Repeat([]byte("x"), 1<<20)...)
	code, body := u.send(t, "/cms/media/drop", "uzun.mp3", content, 700*time.Millisecond, cookie, csrf)
	if code != http.StatusCreated {
		t.Fatalf("slow upload: %d %s", code, body)
	}
	files, _ := os.ReadDir(u.dir)
	if len(files) != 1 {
		t.Fatal(fmt.Sprint(files))
	}
	if info, _ := files[0].Info(); info.Size() != int64(len(content)) {
		t.Errorf("%d of %d bytes", info.Size(), len(content))
	}
}
