package cms

import (
	"strings"
	"testing"
)

// The built-in look passes its own rules, a pale text does not, and nothing
// but colours, known fonts and numbers gets into the style sheet.
func TestThemeContrast(t *testing.T) {
	plain := Theme{}
	if err := plain.check(true); err != nil {
		t.Fatalf("the built-in look: %v", err)
	}
	if contrast("#000000", "#ffffff") != 21 {
		t.Errorf("black on white %v", contrast("#000000", "#ffffff"))
	}
	pale := Theme{Colors: map[string]string{"muted": "#9A9A9A"}}
	if err := pale.check(false); err != nil {
		t.Errorf("a draft may be anything: %v", err)
	}
	if err := pale.check(true); err == nil || !strings.Contains(err.Error(), "muted/paper") {
		t.Errorf("a pale text: %v", err)
	}
	for name, bad := range map[string]Theme{
		"not a colour":          {Colors: map[string]string{"ink": "red;} body{display:none"}},
		"no such token":         {Colors: map[string]string{"evil": "#000000"}},
		"a font from elsewhere": {Fonts: ThemeFonts{Heading: "https://x"}},
		"too large":             {Size: 40},
	} {
		if err := bad.check(false); err == nil {
			t.Errorf("%s passed", name)
		}
	}
	ok := Theme{Colors: map[string]string{"pom": "#7A1F1F"}, Fonts: ThemeFonts{Heading: "georgia"}, Size: 18, Radius: 6}
	if err := ok.check(true); err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"--pom: #7a1f1f;", "--serif: Georgia", "--text-scale: 112.5%;", "--r: 6px;"} {
		if !strings.Contains(ok.CSS(), want) {
			t.Errorf("no %q in %s", want, ok.CSS())
		}
	}
}
