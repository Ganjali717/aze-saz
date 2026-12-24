package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/cms/cmstest"
	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// Files of visitors: read only after the anti-spam check, all or none, into
// the quarantine under the server's names, and as drafts nobody can see.
func TestSubmissionFiles(t *testing.T) {
	keys, err := auth.ParseKeys(strings.Repeat("5a", 32))
	if err != nil {
		t.Fatal(err)
	}
	repo, dir, queued := cmstest.New(), t.TempDir(), []string{}
	svc := cms.NewService(repo, repo, repo, keys, slog.New(slog.NewTextHandler(io.Discard, nil)))
	svc.SetHistory(repo)
	svc.SetTeamwork(repo)
	h := newTestAPI(t, func(o *Options) {
		o.CMS, o.Turnstile, o.Env, o.BaseURL = svc, fakeTurnstile{}, config.EnvProduction, testOrigin
		o.FormLimit = RateLimit{PerMinute: 600, Burst: 600}
		o.Media = &MediaOptions{Quarantine: dir, Enqueue: func(_ context.Context, id, name, _ string) error {
			queued = append(queued, id+" "+name)
			return nil
		}}
	})
	send := func(token string, files map[string]string) int {
		var b bytes.Buffer
		mw := multipart.NewWriter(&b)
		data, _ := json.Marshal(map[string]any{"name": "Elçin", "email": "e@example.az", "subject": "Səsyazma", "message": "Babamın arxivi", "consent": true, "turnstileToken": token})
		_ = mw.WriteField("data", string(data))
		for name, body := range files {
			f, _ := mw.CreateFormFile("file", name)
			_, _ = f.Write([]byte(body))
		}
		_ = mw.Close()
		req := httptest.NewRequest("POST", "/api/v1/submissions", &b)
		req.Header.Set("Content-Type", mw.FormDataContentType())
		req.Header.Set("Origin", testOrigin)
		req.RemoteAddr = "203.0.113.7:5555"
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec.Code
	}
	left := func() int { d, _ := os.ReadDir(dir); return len(d) }
	const png = "\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00"

	if c := send("bad", map[string]string{"a.png": png}); c != http.StatusBadRequest || left() != 0 {
		t.Fatalf("spam: %d, files left %d", c, left())
	}
	if c := send("ok", map[string]string{"a.png": png, "virus.exe": "MZ\x90\x00 program"}); c != http.StatusUnprocessableEntity || left() != 0 || len(repo.Subs) != 0 {
		t.Fatalf("a program among the files: %d, left %d, stored %d", c, left(), len(repo.Subs))
	}
	six := map[string]string{}
	for _, n := range []string{"1.png", "2.png", "3.png", "4.png", "5.png", "6.png"} {
		six[n] = png
	}
	if c := send("ok", six); c != http.StatusUnprocessableEntity || left() != 0 {
		t.Fatalf("six files: %d, left %d", c, left())
	}
	if c := send("ok", map[string]string{"../../etc/ailə şəkli.png": png}); c != http.StatusAccepted {
		t.Fatalf("a picture: %d", c)
	}
	if len(repo.Subs) != 1 || len(repo.Subs[0].Files) != 1 || len(queued) != 1 || left() != 1 {
		t.Fatalf("%+v %v %d", repo.Subs, queued, left())
	}
	ctx, sub := context.Background(), repo.Subs[0]
	doc, err := repo.Get(ctx, domain.KindMedia, sub.Files[0].MediaID)
	if err != nil || doc.Workflow != domain.WfDraft || doc.Editorial.Rights != domain.RightsUnknown {
		t.Fatalf("%v %+v", err, doc)
	}

	// An editor makes a draft of it: once, and without the sender's address.
	ed := cms.Principal{UserID: "u", Email: "r@test.az", Role: cms.RoleContentEditor}
	if _, err := svc.DraftFromSubmission(ctx, ed, sub.ID, domain.Kind("user")); err == nil {
		t.Error("an unknown kind")
	}
	made, err := svc.DraftFromSubmission(ctx, ed, sub.ID, domain.KindArchive)
	if err != nil || !strings.Contains(string(made.Fields), "Səsyazma") {
		t.Fatalf("%v %s", err, made.Fields)
	}
	notes, err := repo.Comments(ctx, domain.Ref{Kind: domain.KindArchive, ID: made.ID})
	if err != nil || len(notes) != 1 || !strings.Contains(notes[0].Body, "Babamın arxivi") || strings.Contains(notes[0].Body, "e@example.az") {
		t.Fatalf("%v %+v", err, notes)
	}
	if _, err := svc.DraftFromSubmission(ctx, ed, sub.ID, domain.KindArchive); err == nil {
		t.Error("two drafts of one entry")
	}
	// Rejecting puts the file into the trash.
	if err := svc.SetSubmissionStatus(ctx, ed, sub.ID, "redd"); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.Get(ctx, domain.KindMedia, sub.Files[0].MediaID); err == nil {
		t.Error("the file of a rejected entry is still in the library")
	}
}
