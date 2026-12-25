package web

import (
	"context"
	"net/http"
	"net/url"
	"slices"
	"strings"
)

// Each language of the site has addresses of its own (QA #230): Azerbaijani
// without a prefix, «/en/…» and «/ru/…» for the others. The office has one.
var (
	languages = []string{"az", "en", "ru"}
	locales   = map[string]string{"az": "az_AZ", "en": "en_US", "ru": "ru_RU"}
)

// Languages are those of the site, the first without a prefix.
func Languages() []string { return slices.Clone(languages) }

// SplitLang takes the language off a path: «/ru/havalar» → ru, «/havalar».
func SplitLang(p string) (lang, rest string) {
	for _, l := range languages[1:] {
		if after, ok := strings.CutPrefix(p, "/"+l); ok && (after == "" || after[0] == '/') {
			if after == "" {
				after = "/"
			}
			return l, after
		}
	}
	return languages[0], p
}

// InLang is the address of a page in a language; SplitLang undoes it.
func InLang(lang, p string) string {
	if lang == languages[0] || !slices.Contains(languages, lang) {
		return p
	}
	if p == "/" {
		return "/" + lang
	}
	return "/" + lang + p
}

type langKey struct{}

// LangOf is the language of the page a Resolver is asked about.
func LangOf(ctx context.Context) string {
	if l, ok := ctx.Value(langKey{}).(string); ok {
		return l
	}
	return languages[0]
}

func isCMS(p string) bool { return p == "/cms" || strings.HasPrefix(p, "/cms/") }

// moved is where an address of another form leads: the links of before
// («?lang=ru») and the office under a language, which must not open past the
// lock on /cms. "" = the address is right.
func moved(p string, q url.Values) (to string, status int) {
	lang, rest := SplitLang(p)
	if isCMS(rest) {
		if lang == languages[0] {
			return "", 0
		}
		return withQuery(rest, q), http.StatusFound
	}
	asked := q.Get("lang")
	if !slices.Contains(languages, asked) {
		return "", 0
	}
	q.Del("lang")
	return withQuery(InLang(asked, rest), q), http.StatusMovedPermanently
}

func withQuery(p string, q url.Values) string {
	// Escaped again: a decoded path could hold «?» or a line break. path.Clean
	// has left one slash in front, so it cannot name another site.
	p = (&url.URL{Path: p}).EscapedPath()
	if s := q.Encode(); s != "" {
		return p + "?" + s
	}
	return p
}
