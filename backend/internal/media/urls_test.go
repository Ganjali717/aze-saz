package media_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
	"github.com/Ganjali717/aze-saz/backend/internal/mediaurl"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
)

// Restricted material gets no URL; an original is never listed; portal_only
// URLs are signed and verify; open URLs point at the public base.
func TestURLsByRights(t *testing.T) {
	secret := []byte(strings.Repeat("k", 32))
	now := time.Unix(1_900_000_000, 0)
	files := map[string][]domain.MediaFile{
		"open":  {{Role: "original", Bucket: testBuckets.Masters, Key: "m/a/original.wav"}, {Role: "audio", Bucket: testBuckets.Public, Key: "m/a/audio.m4a"}},
		"pro":   {{Role: "original", Bucket: testBuckets.Masters, Key: "m/b/original.mp4"}, {Role: "hls", Bucket: testBuckets.Protected, Key: "m/b/hls/master.m3u8"}},
		"restr": {{Role: "original", Bucket: testBuckets.Masters, Key: "m/c/original.wav"}, {Role: "audio", Bucket: testBuckets.Public, Key: "m/c/audio.m4a"}},
	}
	u := media.URLs{PublicBase: "https://cdn.example", SignedBase: "https://media.example", Secret: secret, Buckets: testBuckets, Now: func() time.Time { return now },
		Files: func(context.Context, []string) (map[string][]domain.MediaFile, error) { return files, nil }}
	items := []domain.MediaAsset{
		{ID: "open", Editorial: domain.Editorial{Rights: domain.RightsOpen}},
		{ID: "pro", Editorial: domain.Editorial{Rights: domain.RightsPortalOnly}},
		{ID: "restr", Editorial: domain.Editorial{Rights: domain.RightsRestricted}},
	}
	got, err := u.For(context.Background(), items)
	if err != nil {
		t.Fatal(err)
	}
	if got["restr"] != nil {
		t.Fatal("restricted item has files")
	}
	if a := got["open"].Audio; a == nil || a.URL != "https://cdn.example/m/a/audio.m4a" {
		t.Fatalf("open: %+v", got["open"])
	}
	v := got["pro"].Video
	if v == nil || !strings.HasPrefix(v.HLS, "https://media.example/v1/3/") {
		t.Fatalf("portal_only: %+v", got["pro"])
	}
	key, err := mediaurl.Verify(secret, strings.TrimPrefix(v.HLS, "https://media.example"), now)
	if err != nil || key != "m/b/hls/master.m3u8" {
		t.Fatalf("signed URL does not verify: %v %s", err, key)
	}
	for _, mf := range got {
		if mf.Audio != nil && strings.Contains(mf.Audio.URL, "original") {
			t.Fatal("original exposed")
		}
	}
}

// testBuckets are deliberately not the default names: the code must take
// bucket names from configuration only.
var testBuckets = storage.Names{Public: "t-public", Protected: "t-protected", Masters: "t-masters", Quarantine: "t-quarantine"}
