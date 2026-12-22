package httpapi

import (
	"strings"
	"testing"
	"unicode/utf8"
)

// Audit A-010: a long Azerbaijani file name is cut on a letter boundary.
func TestUploadName(t *testing.T) {
	long := "a" + strings.Repeat("ə", 150) + ".mp3" // 305 bytes; byte 200 is inside a letter
	for in, wantLen := range map[string]int{long: 199, "../../etc/passwd": 6, "Aşıq Ələsgər.mp3": len("Aşıq Ələsgər.mp3")} {
		got := uploadName(in)
		if !utf8.ValidString(got) || len(got) > 200 || strings.Contains(got, "/") {
			t.Errorf("%q → %q", in[:20], got)
		}
		if len(got) != wantLen {
			t.Errorf("%q: %d bytes, want %d", in[:min(20, len(in))], len(got), wantLen)
		}
	}
}
