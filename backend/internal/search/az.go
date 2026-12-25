// Package search holds the Azerbaijani text rules of the portal — case
// mapping, Unicode normalisation, alphabetical order, slugs and the folded
// form used for matching — plus the search service itself.
//
// These functions are the single implementation for the backend: the memory
// store, the future search_norm column (ADR-0002) and the sort keys all call
// them. Test vectors shared with the frontend live in testdata/az/.
package search

import (
	"fmt"
	"strings"
	"sync"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/cases"
	"golang.org/x/text/language"
	"golang.org/x/text/unicode/norm"
)

// Alphabet is the Azerbaijani Latin alphabet in collation order (32 letters).
// I and İ are different letters; so are ı and i.
var Alphabet = []string{
	"A", "B", "C", "Ç", "D", "E", "Ə", "F", "G", "Ğ", "H", "X", "I", "İ", "J", "K",
	"Q", "L", "M", "N", "O", "Ö", "P", "R", "S", "Ş", "T", "U", "Ü", "V", "Y", "Z",
}

// A Caser keeps its state between calls and must not be shared by requests
// that run at the same time: each call takes one from a pool.
func pooled(c func() cases.Caser) func(string) string {
	pool := sync.Pool{New: func() any { x := c(); return &x }}
	return func(s string) string {
		x := pool.Get().(*cases.Caser)
		defer pool.Put(x)
		return x.String(s)
	}
}

var (
	upperAZ = pooled(func() cases.Caser { return cases.Upper(language.Azerbaijani) })
	lowerAZ = pooled(func() cases.Caser { return cases.Lower(language.Azerbaijani) })

	// rank maps every lower-case letter of the alphabet to its position.
	rank = func() map[rune]int {
		m := make(map[rune]int, len(Alphabet))
		for i, l := range Alphabet {
			m[[]rune(Lower(l))[0]] = i
		}
		return m
	}()
)

// NFC returns s in Unicode Normalization Form C. All text entering the system
// (API input, CMS, seed, search queries) passes through it.
func NFC(s string) string { return norm.NFC.String(s) }

// Upper upper-cases s by Azerbaijani rules: i → İ, ı → I.
func Upper(s string) string { return upperAZ(NFC(s)) }

// Lower lower-cases s by Azerbaijani rules: İ → i, I → ı.
func Lower(s string) string { return lowerAZ(NFC(s)) }

// fold maps Azerbaijani-specific letters to their closest ASCII letter. It is
// applied after Lower, so only lower-case forms are needed.
var fold = strings.NewReplacer("ə", "e", "ı", "i", "ö", "o", "ü", "u", "ş", "s", "ç", "c", "ğ", "g")

// Fold is the matching form of s: lower case by Azerbaijani rules, letters
// transliterated (ə→e, ı→i, ö→o, ü→u, ş→s, ç→c, ğ→g), combining marks dropped
// and whitespace collapsed. "Qoşma", "QOŞMA" and "qosma" all fold to "qosma".
func Fold(s string) string {
	s = fold.Replace(Lower(s))
	var b strings.Builder
	b.Grow(len(s))
	space := false
	for _, r := range norm.NFD.String(s) {
		switch {
		case unicode.Is(unicode.Mn, r):
			continue
		case unicode.IsSpace(r):
			space = b.Len() > 0
			continue
		}
		if space {
			b.WriteByte(' ')
			space = false
		}
		b.WriteRune(r)
	}
	return b.String()
}

// Slug returns a URL slug: folded, with every run of non [a-z0-9] characters
// replaced by a single hyphen, trimmed of hyphens.
func Slug(s string) string {
	var b strings.Builder
	hyphen := false
	for _, r := range Fold(s) {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			if hyphen && b.Len() > 0 {
				b.WriteByte('-')
			}
			hyphen = false
			b.WriteRune(r)
			continue
		}
		hyphen = true
	}
	return b.String()
}

// Letter returns the alphabet letter s starts with (upper case, e.g. "Ə" or
// "İ"), or "" when s does not start with a letter of the alphabet.
func Letter(s string) string {
	r, _ := utf8.DecodeRuneInString(Lower(strings.TrimSpace(s)))
	if i, ok := rank[r]; ok {
		return Alphabet[i]
	}
	return ""
}

// SortKey returns a byte-comparable key that orders strings by the
// Azerbaijani alphabet, independent of locale or database collation. Letters
// of the alphabet map to two-digit ranks; digits sort before letters; any
// other character is kept after them so the key stays deterministic.
func SortKey(s string) string {
	var b strings.Builder
	for _, r := range Lower(s) {
		switch i, ok := rank[r]; {
		case ok:
			fmt.Fprintf(&b, "b%02d", i)
		case r >= '0' && r <= '9':
			fmt.Fprintf(&b, "a%c0", r)
		case unicode.IsSpace(r):
			b.WriteString("0__")
		case unicode.IsLetter(r):
			fmt.Fprintf(&b, "c%06x", r)
		}
	}
	return b.String()
}

// Compare orders a and b by the Azerbaijani alphabet.
func Compare(a, b string) int { return strings.Compare(SortKey(a), SortKey(b)) }

// StripAshiqPrefix drops a leading "Aşıq " title, case-insensitively, so lists
// sort by the artist's own name (TZ v2 §3.A).
func StripAshiqPrefix(s string) string {
	s = strings.TrimSpace(NFC(s))
	if f := Fold(s); strings.HasPrefix(f, "asiq ") {
		_, rest, _ := strings.Cut(s, " ")
		return strings.TrimSpace(rest)
	}
	return s
}
