package research

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/seed"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// entity is one record of a Dataset as JSON, with its kind (the Dataset
// field) and whether it is sample data.
type entity struct {
	kind   string
	id     string
	sample bool
	json   map[string]any
}

func entities(t *testing.T, d store.Dataset) []entity {
	t.Helper()
	var out []entity
	v := reflect.ValueOf(d)
	for i := range v.NumField() {
		f := v.Field(i)
		if f.Kind() != reflect.Slice || v.Type().Field(i).Name == "Relations" {
			continue
		}
		for j := range f.Len() {
			raw, err := json.Marshal(f.Index(j).Interface())
			if err != nil {
				t.Fatal(err)
			}
			var m map[string]any
			if err := json.Unmarshal(raw, &m); err != nil {
				t.Fatal(err)
			}
			id, _ := m["id"].(string)
			out = append(out, entity{kind: v.Type().Field(i).Name, id: id, sample: isSample(m), json: m})
		}
	}
	return out
}

func isSample(m map[string]any) bool {
	if b, ok := m["isSample"].(bool); ok {
		return b
	}
	if e, ok := m["editorial"].(map[string]any); ok {
		b, _ := e["isSample"].(bool)
		return b
	}
	return false
}

// strs collects every string value of a JSON value.
func strs(v any, out *[]string) {
	switch x := v.(type) {
	case string:
		*out = append(*out, x)
	case []any:
		for _, e := range x {
			strs(e, out)
		}
	case map[string]any:
		for _, e := range x {
			strs(e, out)
		}
	}
}

// Sample data (seed, isSample) must never be tied to a real ashiq: not by a
// relation, not by an id inside the record, not by the ashiq's name in its
// text. Sample ashiqs carry «Nümunə» in their name, so no initials can be
// read as a real master (EM 2026-12-22).
func TestSampleDataNeverTouchesRealAshiqs(t *testing.T) {
	sd, err := seed.Load()
	if err != nil {
		t.Fatal(err)
	}
	rd, _ := read(t)

	all := append(entities(t, sd), entities(t, rd)...)
	realAshiq := map[string]string{} // id → display name
	sampleIDs := map[string]bool{}   // kind/id
	nSampleAshiqs := 0
	for _, e := range all {
		if e.sample {
			sampleIDs[e.kind+"/"+e.id] = true
		}
		if e.kind != "Ashiqs" {
			continue
		}
		name, _ := e.json["displayName"].(string)
		if e.sample {
			nSampleAshiqs++
			if !strings.HasPrefix(name, "Nümunə aşıq ") {
				t.Errorf("sample ashiq %s is named %q, want «Nümunə aşıq N»", e.id, name)
			}
			continue
		}
		realAshiq[e.id] = name
	}
	if nSampleAshiqs == 0 || len(realAshiq) == 0 {
		t.Fatalf("test data missing: %d sample, %d real ashiqs", nSampleAshiqs, len(realAshiq))
	}

	for _, e := range all {
		if !e.sample {
			continue
		}
		var ss []string
		strs(e.json, &ss)
		for _, s := range ss {
			if s == e.id {
				continue
			}
			if name, ok := realAshiq[s]; ok {
				t.Errorf("sample %s/%s refers to real ashiq %s (%s)", e.kind, e.id, s, name)
			}
			for id, name := range realAshiq {
				if len([]rune(name)) >= 6 && strings.Contains(s, name) {
					t.Errorf("sample %s/%s names real ashiq %s (%q)", e.kind, e.id, id, name)
				}
			}
		}
	}

	kindOf := map[domain.Kind]string{domain.KindAshiq: "Ashiqs"}
	for _, r := range append(sd.Relations, rd.Relations...) {
		for _, pair := range [][2]domain.Ref{{r.From, r.To}, {r.To, r.From}} {
			a, b := pair[0], pair[1]
			if b.Kind != domain.KindAshiq || sampleIDs[kindOf[b.Kind]+"/"+b.ID] {
				continue
			}
			if _, real := realAshiq[b.ID]; !real {
				continue
			}
			if relSample(sampleIDs, a) {
				t.Errorf("relation %s links sample %s/%s to real ashiq %s", r.ID, a.Kind, a.ID, b.ID)
			}
		}
	}
}

// relSample reports whether a relation end is a sample record of any kind.
func relSample(sampleIDs map[string]bool, r domain.Ref) bool {
	for k := range sampleIDs {
		if strings.HasSuffix(k, "/"+r.ID) {
			return true
		}
	}
	return false
}
