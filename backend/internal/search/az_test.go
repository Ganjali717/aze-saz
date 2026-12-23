package search

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"testing"
)

// vectors reads a file from the repository-level testdata/az directory, which
// the frontend tests read as well.
func vectors(t *testing.T, name string, v any) {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("..", "..", "..", "testdata", "az", name))
	if err != nil {
		t.Fatalf("read vectors: %v", err)
	}
	if err := json.Unmarshal(data, v); err != nil {
		t.Fatalf("parse %s: %v", name, err)
	}
}

func TestCase(t *testing.T) {
	var cases []struct{ Input, Upper, Lower string }
	vectors(t, "case.json", &cases)
	for _, c := range cases {
		if got := Upper(c.Input); got != c.Upper {
			t.Errorf("Upper(%q) = %q, want %q", c.Input, got, c.Upper)
		}
		if got := Lower(c.Input); got != c.Lower {
			t.Errorf("Lower(%q) = %q, want %q", c.Input, got, c.Lower)
		}
	}
}

func TestFold(t *testing.T) {
	var cases []struct{ Input, Fold string }
	vectors(t, "fold.json", &cases)
	for _, c := range cases {
		if got := Fold(c.Input); got != c.Fold {
			t.Errorf("Fold(%q) = %q, want %q", c.Input, got, c.Fold)
		}
	}
}

func TestSlug(t *testing.T) {
	var cases []struct{ Input, Slug string }
	vectors(t, "slug.json", &cases)
	for _, c := range cases {
		if got := Slug(c.Input); got != c.Slug {
			t.Errorf("Slug(%q) = %q, want %q", c.Input, got, c.Slug)
		}
	}
}

func TestLetter(t *testing.T) {
	var cases []struct{ Input, Letter string }
	vectors(t, "letter.json", &cases)
	for _, c := range cases {
		if got := Letter(c.Input); got != c.Letter {
			t.Errorf("Letter(%q) = %q, want %q", c.Input, got, c.Letter)
		}
	}
}

func TestStripAshiqPrefix(t *testing.T) {
	var cases []struct{ Input, Name string }
	vectors(t, "ashiq-name.json", &cases)
	for _, c := range cases {
		if got := StripAshiqPrefix(c.Input); got != c.Name {
			t.Errorf("StripAshiqPrefix(%q) = %q, want %q", c.Input, got, c.Name)
		}
	}
}

func TestSortOrder(t *testing.T) {
	var file struct{ Cases [][]string }
	vectors(t, "sort.json", &file)
	for _, want := range file.Cases {
		got := slices.Clone(want)
		slices.Reverse(got)
		slices.SortStableFunc(got, Compare)
		if !slices.Equal(got, want) {
			t.Errorf("sorted %v, want %v", got, want)
		}
	}
}

func TestAlphabet(t *testing.T) {
	if len(Alphabet) != 32 {
		t.Fatalf("alphabet has %d letters, want 32", len(Alphabet))
	}
	for i := 1; i < len(Alphabet); i++ {
		if Compare(Alphabet[i-1], Alphabet[i]) >= 0 {
			t.Errorf("%s must sort before %s", Alphabet[i-1], Alphabet[i])
		}
	}
}

// Requests fold and lower texts at the same time (run with -race).
func TestCasesTogether(t *testing.T) {
	var wg sync.WaitGroup
	for range 8 {
		wg.Go(func() {
			for range 200 {
				if got := Lower("AŞIQ ƏLƏSGƏR İsa"); got != "aşıq ələsgər isa" {
					t.Errorf("Lower = %q", got)
				}
				if got := Upper("ilham"); got != "İLHAM" {
					t.Errorf("Upper = %q", got)
				}
			}
		})
	}
	wg.Wait()
}
