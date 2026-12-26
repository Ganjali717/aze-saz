package cms_test

import (
	"bytes"
	"encoding/json"
	"os"
	"testing"
)

// The Worker makes the letters from its own copy of the words.
func TestLetterWords(t *testing.T) {
	ours, err := os.ReadFile("letters.json")
	if err != nil {
		t.Fatal(err)
	}
	theirs, err := os.ReadFile("../../../infra/cloudflare/mail-worker/src/letters.json")
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(ours, theirs) {
		t.Error("letters.json of the api and of the Worker differ")
	}
	var all map[string]map[string]struct {
		Subject, Title string
		Body           []string
		NotYou         string `json:"not_you"`
	}
	if err := json.Unmarshal(ours, &all); err != nil || len(all) != 3 {
		t.Fatalf("%d letters, %v", len(all), err)
	}
	for name, in := range all {
		for _, lang := range []string{"az", "en", "ru"} {
			if w := in[lang]; w.Subject == "" || w.Title == "" || len(w.Body) == 0 || w.NotYou == "" {
				t.Errorf("%s in %s: %+v", name, lang, w)
			}
		}
	}
}
