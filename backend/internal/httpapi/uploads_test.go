package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
	"github.com/Ganjali717/aze-saz/backend/internal/uploads"
	"github.com/Ganjali717/aze-saz/backend/internal/uploads/uploadstest"
)

const uploadBucket = "goyce-quarantine-test"

type partsEnv struct {
	*cmsEnv
	queued map[string]string
	scan   string
}

func newPartsEnv(t *testing.T, st storage.Multipart) *partsEnv {
	t.Helper()
	e := &partsEnv{cmsEnv: newCMSEnv(t), queued: map[string]string{}}
	e.h = newTestAPI(t, func(o *Options) {
		o.CMS, o.Env, o.BaseURL = e.svc, config.EnvProduction, testOrigin
		o.LoginLimit = RateLimit{PerMinute: 600, Burst: 600}
		o.Media = &MediaOptions{Store: st,
			Uploads: &uploads.Service{Store: st, Bucket: uploadBucket, Repo: &uploadstest.Repo{}, Now: time.Now},
			Scan:    func(context.Context, string) (string, error) { return e.scan, nil },
			Original: func(context.Context, string) (string, string, error) {
				return "masters", "m/x/original.mp4", nil
			},
			Enqueue: func(_ context.Context, id, name, _ string) error { e.queued[id] = name; return nil }}
	})
	return e
}

func (e *partsEnv) call(t *testing.T, method, path string, body any, c, x string, want int, out any) {
	t.Helper()
	rec := e.do(method, "/api/v1"+path, body, c, x)
	if rec.Code != want {
		t.Fatalf("%s %s: %d %s, want %d", method, path, rec.Code, rec.Body, want)
	}
	if out != nil {
		if err := json.Unmarshal(rec.Body.Bytes(), out); err != nil {
			t.Fatal(err)
		}
	}
}

// uploadInParts sends a file of two parts the way the browser does; put
// carries one part to its URL.
func uploadInParts(t *testing.T, st storage.Multipart, put func(url string, n int, data []byte)) {
	e := newPartsEnv(t, st)
	c, x := e.login(t, cms.RoleMediaArchivist)
	data := append([]byte("ID3"), bytes.Repeat([]byte("saz "), uploads.PartSize/4+100)...)
	var u uploadView
	e.call(t, "POST", "/cms/uploads", map[string]any{"name": "Uzun yazı.mp3", "size": len(data), "modified": 5}, c, x, http.StatusCreated, &u)
	if u.Parts != 2 || u.PartSize != uploads.PartSize {
		t.Fatalf("%+v", u)
	}
	var signed struct{ URLs map[int]string }
	e.call(t, "POST", "/cms/uploads/"+u.ID+"/parts", map[string]any{"parts": []int{1, 2}}, c, x, http.StatusOK, &signed)
	put(signed.URLs[1], 1, data[:uploads.PartSize])
	e.call(t, "POST", "/cms/uploads/"+u.ID+"/complete", map[string]any{}, c, x, http.StatusConflict, nil)

	// After a reload: the same upload, one part is there.
	var mine struct{ Items []uploadView }
	e.call(t, "GET", "/cms/uploads", nil, c, x, http.StatusOK, &mine)
	if len(mine.Items) != 1 || fmt.Sprint(mine.Items[0].Done, mine.Items[0].Modified) != "[1] 5" {
		t.Fatalf("%+v", mine)
	}
	// It does not exist for another editor.
	c2, x2 := e.login(t, cms.RoleSuperAdmin)
	for _, r := range [][2]string{{"POST", "/parts"}, {"POST", "/complete"}, {"DELETE", ""}} {
		e.call(t, r[0], "/cms/uploads/"+u.ID+r[1], map[string]any{}, c2, x2, http.StatusNotFound, nil)
	}
	put(signed.URLs[2], 2, data[uploads.PartSize:])
	var doc cms.ItemDoc
	e.call(t, "POST", "/cms/uploads/"+u.ID+"/complete", map[string]any{}, c, x, http.StatusCreated, &doc)
	if cms.TitleOf(doc) != "Uzun yazı" || doc.Workflow != "draft" || doc.Editorial.Rights != "unknown" || !strings.HasPrefix(e.queued[doc.ID], "s3:in/") {
		t.Fatalf("%+v queued %q", doc, e.queued[doc.ID])
	}
	key := strings.TrimPrefix(e.queued[doc.ID], "s3:")
	if info, err := st.Head(context.Background(), uploadBucket, key); err != nil || info.Size != int64(len(data)) {
		t.Fatalf("object: %v %d bytes", err, info.Size)
	}
	e.call(t, "GET", "/cms/uploads", nil, c, x, http.StatusOK, &mine)
	if len(mine.Items) != 0 {
		t.Errorf("the finished upload is still listed")
	}

	// Not a media file: no draft, nothing left in the bucket.
	before := len(e.queued)
	e.call(t, "POST", "/cms/uploads", map[string]any{"name": "a.mp4", "size": 4, "modified": 1}, c, x, http.StatusCreated, &u)
	e.call(t, "POST", "/cms/uploads/"+u.ID+"/parts", map[string]any{"parts": []int{1}}, c, x, http.StatusOK, &signed)
	put(signed.URLs[1], 1, []byte("MZ a"))
	e.call(t, "POST", "/cms/uploads/"+u.ID+"/complete", map[string]any{}, c, x, http.StatusUnprocessableEntity, nil)
	e.call(t, "DELETE", "/cms/uploads/"+u.ID, nil, c, x, http.StatusNotFound, nil)
	if len(e.queued) != before {
		t.Error("a program was queued")
	}
	if strings.Contains(e.logs.String(), "X-Amz-Signature") {
		t.Error("a presigned URL is in the log")
	}
	_ = st.Delete(context.Background(), uploadBucket, key)
}

func TestUploadInParts(t *testing.T) {
	st := storage.NewFake()
	uploadInParts(t, st, func(url string, n int, data []byte) {
		path, query, _ := strings.Cut(strings.TrimPrefix(url, "https://fake.invalid/"+uploadBucket+"/"), "?")
		_, rest, _ := strings.Cut(query, "uploadId=")
		id, _, _ := strings.Cut(rest, "&")
		st.PutPart(uploadBucket, path, id, n, data)
	})
}

// The same against a real S3 service (CI job s3-contract: SeaweedFS), with
// the browser's preflight.
func TestContractUploadInParts(t *testing.T) {
	ep := os.Getenv("S3_TEST_ENDPOINT")
	if ep == "" {
		t.Skip("S3_TEST_ENDPOINT is not set")
	}
	st, err := storage.NewS3(storage.Config{Endpoint: ep, AccessKey: os.Getenv("S3_TEST_ACCESS_KEY_ID"), SecretKey: os.Getenv("S3_TEST_SECRET_ACCESS_KEY")})
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	if err := st.EnsureBuckets(ctx, []string{uploadBucket}); err != nil {
		t.Fatal(err)
	}
	if err := st.SetUploadCORS(ctx, uploadBucket, []string{testOrigin}); err != nil {
		t.Fatal(err)
	}
	send := func(method, url, origin string, data []byte, hdr map[string]string) *http.Response {
		req, _ := http.NewRequestWithContext(ctx, method, url, bytes.NewReader(data))
		req.Header.Set("Origin", origin)
		for k, v := range hdr {
			req.Header.Set(k, v)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		_ = res.Body.Close()
		return res
	}
	uploadInParts(t, st, func(url string, n int, data []byte) {
		ask := map[string]string{"Access-Control-Request-Method": "PUT"}
		if r := send(http.MethodOptions, url, testOrigin, nil, ask); r.Header.Get("Access-Control-Allow-Origin") == "" {
			t.Errorf("part %d: preflight refused: %d", n, r.StatusCode)
		}
		if r := send(http.MethodOptions, url, "https://evil.example", nil, ask); r.Header.Get("Access-Control-Allow-Origin") != "" {
			t.Errorf("another site may send parts")
		}
		if r := send(http.MethodPut, url, testOrigin, data, nil); r.StatusCode != http.StatusOK {
			t.Fatalf("part %d: %d", n, r.StatusCode)
		}
		// The URL is for this part only.
		if r := send(http.MethodPut, strings.Replace(url, fmt.Sprintf("partNumber=%d", n), "partNumber=9", 1), testOrigin, []byte("x"), nil); r.StatusCode == http.StatusOK {
			t.Error("the URL of one part works for another")
		}
	})
}

// Without S3_QUARANTINE_BUCKET the browser is told so and sends directly.
func TestUploadsOff(t *testing.T) {
	e := newPartsEnv(t, storage.NewFake())
	e.h = newTestAPI(t, func(o *Options) {
		o.CMS, o.Env, o.BaseURL, o.Media = e.svc, config.EnvProduction, testOrigin, &MediaOptions{}
		o.LoginLimit = RateLimit{PerMinute: 600, Burst: 600}
	})
	c, x := e.login(t, cms.RoleSuperAdmin)
	e.call(t, "POST", "/cms/uploads", map[string]any{"name": "a", "size": 1}, c, x, http.StatusServiceUnavailable, nil)
}

// An original over the scanner's limit is for super admins only (EM 23.12).
func TestUnscannedOriginal(t *testing.T) {
	e := newPartsEnv(t, storage.NewFake())
	for _, tc := range []struct {
		scan string
		role cms.Role
		want int
	}{
		{media.ScanTooLarge, cms.RoleMediaArchivist, http.StatusForbidden}, {media.ScanTooLarge, cms.RoleSuperAdmin, http.StatusOK},
		{media.ScanClean, cms.RoleMediaArchivist, http.StatusOK},
	} {
		e.scan = tc.scan
		c, x := e.login(t, tc.role)
		e.call(t, "GET", "/cms/media/m/original", nil, c, x, tc.want, nil)
	}
}
