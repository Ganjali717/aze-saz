package mediaurl

import (
	"encoding/base64"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

type vectors struct {
	Material string `json:"hmac_test_material_b64url"`
	Cases    []struct {
		Name, Key, Rights, Path string
		Depth                   int
		Exp                     int64
	} `json:"cases"`
	Attacks []struct {
		Name     string `json:"name"`
		PathRaw  string `json:"path_raw"`
		PathSeen string `json:"path_seen"`
	} `json:"attacks"`
}

// The shared vectors of the Worker (infra/cloudflare/worker/test/vectors).
func TestVectors(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "..", "infra", "cloudflare", "worker", "test", "vectors", "media-url-v1.json"))
	if err != nil {
		t.Fatal(err)
	}
	var v vectors
	if err := json.Unmarshal(raw, &v); err != nil {
		t.Fatal(err)
	}
	secret, err := base64.RawURLEncoding.DecodeString(v.Material)
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range v.Cases {
		got, err := Sign(secret, c.Key, c.Depth, c.Exp, c.Rights)
		if err != nil || got != c.Path {
			t.Errorf("%s: got %s, want %s (%v)", c.Name, got, c.Path, err)
		}
		now := time.Unix(c.Exp-600, 0)
		if c.Rights == "portal_only" {
			if key, err := Verify(secret, c.Path, now); err != nil || key != c.Key {
				t.Errorf("%s: verify: %v", c.Name, err)
			}
		} else if _, err := Verify(secret, c.Path, now); err == nil {
			t.Errorf("%s: rights %s accepted", c.Name, c.Rights)
		}
		if _, err := Verify(secret, c.Path, time.Unix(c.Exp+1, 0)); err == nil {
			t.Errorf("%s: expired accepted", c.Name)
		}
	}
	if len(v.Attacks) == 0 {
		t.Fatal("no attack vectors")
	}
	for _, a := range v.Attacks {
		for _, p := range []string{a.PathRaw, a.PathSeen} {
			if _, err := Verify(secret, p, time.Unix(1767225600-600, 0)); err == nil {
				t.Errorf("attack accepted: %s (%s)", a.Name, p)
			}
		}
	}
}
