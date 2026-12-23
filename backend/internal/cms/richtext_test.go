package cms_test

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

func richSave(t *testing.T, doc string) (cms.ItemDoc, error) {
	t.Helper()
	svc, repo := histEnv(t)
	for _, r := range []domain.Ref{{Kind: domain.KindMedia, ID: "m-1"}, {Kind: domain.KindSource, ID: "src-1"}} {
		repo.PutItem(cms.ItemDoc{Kind: r.Kind, ID: r.ID, Fields: json.RawMessage(`{}`)})
	}
	d := ashiq("r", "R")
	d.Fields = json.RawMessage(`{"slug":"r","displayName":"R","bio":"köhnə","rich":{"bio":` + doc + `}}`)
	return svc.Save(context.Background(), content, d, true)
}

func TestRichText(t *testing.T) {
	d, err := richSave(t, `{"type":"doc","content":[
		{"type":"heading","attrs":{"level":2,"id":"x"},"content":[{"type":"text","text":"Həyatı"}]},
		{"type":"paragraph","attrs":{"class":"x"},"content":[{"type":"text","text":"Ağkilsə","marks":[{"type":"bold"},{"type":"link","attrs":{"href":"/mekan/agkilse","target":"_blank"}}]},{"type":"footnote","attrs":{"sourceId":"src-1"}}]},
		{"type":"stanza","content":[{"type":"text","text":"Dağlar"},{"type":"hardBreak"},{"type":"text","text":"Durnalar"}]},
		{"type":"media","attrs":{"id":"m-1","size":"wide","caption":" Foto "}}]}`)
	if err != nil {
		t.Fatal(err)
	}
	var f struct {
		Bio  string                     `json:"bio"`
		Rich map[string]json.RawMessage `json:"rich"`
	}
	if err := json.Unmarshal(d.Fields, &f); err != nil {
		t.Fatal(err)
	}
	if f.Bio != "Həyatı\n\nAğkilsə\n\nDağlar\nDurnalar" {
		t.Errorf("plain text %q", f.Bio)
	}
	s := string(f.Rich["bio"])
	for _, bad := range []string{"target", "class", `"id":"x"`, " Foto "} {
		if strings.Contains(s, bad) {
			t.Errorf("%q was stored: %s", bad, s)
		}
	}
	// Paragraphs alone are a plain text.
	d, err = richSave(t, `{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Bir"}]},{"type":"paragraph"}]}`)
	if err != nil || strings.Contains(string(d.Fields), `"rich"`) || !strings.Contains(string(d.Fields), `"bio":"Bir"`) {
		t.Errorf("%v %s", err, d.Fields)
	}
}

// Nothing outside the list gets in: neither as a node, a mark, an attribute
// nor a link.
func TestRichTextRefuses(t *testing.T) {
	p := func(inline string) string {
		return `{"type":"doc","content":[{"type":"paragraph","content":[` + inline + `]}]}`
	}
	deep := `{"type":"paragraph"}`
	for range 20 {
		deep = `{"type":"bulletList","content":[{"type":"listItem","content":[` + deep + `]}]}`
	}
	for name, doc := range map[string]string{
		"not a document": `"<script>alert(1)</script>"`,
		"html node":      `{"type":"doc","content":[{"type":"html","attrs":{"html":"<img src=x onerror=alert(1)>"}}]}`,
		"iframe":         `{"type":"doc","content":[{"type":"iframe","attrs":{"src":"https://x"}}]}`,
		"javascript":     p(`{"type":"text","text":"x","marks":[{"type":"link","attrs":{"href":"javascript:alert(1)"}}]}`),
		"hidden scheme":  p(`{"type":"text","text":"x","marks":[{"type":"link","attrs":{"href":"java\tscript:alert(1)"}}]}`),
		"data":           p(`{"type":"text","text":"x","marks":[{"type":"link","attrs":{"href":"data:text/html,x"}}]}`),
		"other host":     p(`{"type":"text","text":"x","marks":[{"type":"link","attrs":{"href":"//evil.example"}}]}`),
		"style mark":     p(`{"type":"text","text":"x","marks":[{"type":"textStyle","attrs":{"color":"red"}}]}`),
		"extra key":      p(`{"type":"text","text":"x","html":"<b>"}`),
		"h1":             `{"type":"doc","content":[{"type":"heading","attrs":{"level":1}}]}`,
		"block inline":   p(`{"type":"heading","attrs":{"level":2}}`),
		"bold stanza":    `{"type":"doc","content":[{"type":"stanza","content":[{"type":"footnote","attrs":{"text":"x"}}]}]}`,
		"missing media":  `{"type":"doc","content":[{"type":"media","attrs":{"id":"m-404"}}]}`,
		"missing source": p(`{"type":"footnote","attrs":{"sourceId":"src-404"}}`),
		"empty note":     p(`{"type":"footnote","attrs":{}}`),
		"media size":     `{"type":"doc","content":[{"type":"media","attrs":{"id":"m-1","size":"position:fixed"}}]}`,
		"too deep":       `{"type":"doc","content":[` + deep + `]}`,
		"too long":       p(strings.Repeat(`{"type":"hardBreak"},`, 5001) + `{"type":"hardBreak"}`),
	} {
		if d, err := richSave(t, doc); err == nil {
			t.Errorf("%s was saved: %s", name, d.Fields)
		}
	}
	svc, _ := histEnv(t)
	d := ashiq("q", "Q")
	d.Fields = json.RawMessage(`{"slug":"q","displayName":"Q","rich":{"period":{"type":"doc"}}}`)
	if _, err := svc.Save(context.Background(), content, d, true); err == nil {
		t.Error("a field without formatting took a document")
	}
}
