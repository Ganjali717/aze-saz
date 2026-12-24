package cms

import (
	"fmt"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// Theme is the look of the public site (mockup A21): colours, fonts, base
// size and corner radius over the built-in tokens (frontend tokens.css).
type Theme struct {
	Preset string            `json:"preset"`
	Colors map[string]string `json:"colors"`
	Fonts  ThemeFonts        `json:"fonts"`
	// Size of the body text in px.
	Size   int `json:"size"`
	Radius int `json:"radius"`
}

// ThemeFonts are fonts the site already carries: a theme loads nothing.
type ThemeFonts struct {
	Heading string `json:"heading"`
	Body    string `json:"body"`
}

// ThemeColors are the tokens a theme may change, with the built-in values.
var ThemeColors = map[string]string{
	"paper": "#faf9f6", "parch": "#f1eee8", "parch2": "#e6e1d8", "line": "#ddd8cd",
	"ink": "#1b1916", "ink2": "#3a352f", "muted": "#5a544b",
	"pom": "#8f2d2a", "pom2": "#a9403a", "gold": "#b88a3e", "gold2": "#d9b36a",
	"night": "#16211f", "teal": "#24403b", "teal2": "#2f5650", "ok": "#3d6b4f", "on": "#ffffff",
	"card": "#ffffff", "link": "#8f2d2a",
}

// ThemeFontStacks are the font choices.
var ThemeFontStacks = map[string]string{
	"cormorant": "'Cormorant Garamond', Georgia, 'Times New Roman', serif",
	"inter":     "Inter, 'Segoe UI', Arial, sans-serif",
	"georgia":   "Georgia, 'Times New Roman', serif",
	"arial":     "Arial, 'Segoe UI', sans-serif",
}

// ThemePair is a text colour on a background the site uses, with the ratio
// it needs (WCAG 2.2 AA: 4.5 for text, 3 for large text and signs).
type ThemePair struct {
	Text string  `json:"text"`
	On   string  `json:"on"`
	Min  float64 `json:"min"`
}

// ThemePairs is every pair that must stay readable. The editor checks the
// same list while the colours are chosen.
var ThemePairs = []ThemePair{
	{"ink", "paper", 4.5}, {"ink", "parch", 4.5}, {"ink", "parch2", 4.5},
	{"ink2", "paper", 4.5}, {"ink2", "parch", 4.5},
	{"muted", "paper", 4.5}, {"muted", "parch", 4.5}, {"muted", "parch2", 4.5},
	{"link", "paper", 4.5}, {"link", "parch", 4.5}, {"link", "card", 4.5}, {"ink", "card", 4.5}, {"muted", "card", 4.5}, {"ok", "card", 4.5}, {"teal", "paper", 4.5}, {"ok", "paper", 4.5},
	{"on", "pom", 4.5}, {"on", "pom2", 4.5}, {"on", "night", 4.5}, {"on", "teal", 4.5}, {"on", "teal2", 4.5},
	{"gold2", "night", 4.5}, {"gold2", "teal", 4.5}, {"night", "gold2", 4.5},
}

var hexRe = regexp.MustCompile(`^#[0-9a-f]{6}$`)

func (t *Theme) check(final bool) error {
	if t.Preset != "" && !sectionIDRe.MatchString(t.Preset) {
		return ValidationError{"invalid query"}
	}
	if t.Colors == nil {
		t.Colors = map[string]string{}
	}
	for k, v := range t.Colors {
		v = strings.ToLower(strings.TrimSpace(v))
		if _, ok := ThemeColors[k]; !ok {
			return ValidationError{"unknown fields: " + k}
		}
		if !hexRe.MatchString(v) {
			return ValidationError{"color: like #8f2d2a"}
		}
		t.Colors[k] = v
	}
	if t.Fonts.Heading == "" {
		t.Fonts.Heading = "cormorant"
	}
	if t.Fonts.Body == "" {
		t.Fonts.Body = "inter"
	}
	if ThemeFontStacks[t.Fonts.Heading] == "" || ThemeFontStacks[t.Fonts.Body] == "" {
		return ValidationError{"unknown font"}
	}
	if t.Size == 0 {
		t.Size = 16
	}
	if t.Size < 14 || t.Size > 20 || t.Radius < 0 || t.Radius > 28 {
		return ValidationError{"theme: size 14–20, radius 0–28"}
	}
	if final {
		if bad := t.Unreadable(); len(bad) > 0 {
			return ValidationError{"theme contrast: " + strings.Join(bad, ", ")}
		}
	}
	return nil
}

func (t Theme) color(k string) string {
	if v := t.Colors[k]; v != "" {
		return v
	}
	return ThemeColors[k]
}

// Unreadable lists the pairs below their ratio, as «muted/paper 3.9».
func (t Theme) Unreadable() []string {
	var out []string
	for _, p := range ThemePairs {
		if r := contrast(t.color(p.Text), t.color(p.On)); r < p.Min {
			// Rounded down: 4.49 is not 4.5.
			out = append(out, fmt.Sprintf("%s/%s %.1f", p.Text, p.On, math.Floor(r*10)/10))
		}
	}
	return out
}

func luminance(hex string) float64 {
	n, _ := strconv.ParseUint(hex[1:], 16, 32) // hexRe
	f := func(shift uint) float64 {
		c := float64((n>>shift)&0xff) / 255
		if c <= 0.04045 {
			return c / 12.92
		}
		return math.Pow((c+0.055)/1.055, 2.4)
	}
	return 0.2126*f(16) + 0.7152*f(8) + 0.0722*f(0)
}

func contrast(a, b string) float64 {
	x, y := luminance(a), luminance(b)
	if x < y {
		x, y = y, x
	}
	return (x + 0.05) / (y + 0.05)
}

// CSS is the theme as custom properties. Every value was checked, so nothing
// but colours, known fonts and numbers gets into the file.
func (t Theme) CSS() string {
	var b strings.Builder
	// Twice :root: wins over tokens.css whichever file comes first.
	b.WriteString(":root:root {\n")
	keys := make([]string, 0, len(t.Colors))
	for k := range t.Colors {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	for _, k := range keys {
		fmt.Fprintf(&b, "  --%s: %s;\n", k, t.Colors[k])
	}
	fmt.Fprintf(&b, "  --serif: %s;\n  --sans: %s;\n  --text-scale: %g%%;\n  --r: %dpx;\n}\n",
		ThemeFontStacks[t.Fonts.Heading], ThemeFontStacks[t.Fonts.Body], float64(t.Size)/16*100, t.Radius)
	return b.String()
}
