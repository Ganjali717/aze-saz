package cms

import (
	"fmt"
	"net/url"
	"strings"
)

// checkURLFields walks the fields of an item and refuses a link that is not
// http(s) or a site path (audit A-009): «javascript:», «data:» and the like
// would end up in an href on the public site. Keys named "url" or ending in
// "Url" are links (sourceUrl, licenseUrl, pageUrl, sources[].url,
// meta.url).
func checkURLFields(v any, path string) error {
	switch x := v.(type) {
	case map[string]any:
		for k, val := range x {
			p := k
			if path != "" {
				p = path + "." + k
			}
			if s, ok := val.(string); ok && (k == "url" || strings.HasSuffix(k, "Url")) {
				if !safeLink(s) {
					return ValidationError{fmt.Sprintf("%s: an http(s):// address or a site path starting with /", p)}
				}
				continue
			}
			if err := checkURLFields(val, p); err != nil {
				return err
			}
		}
	case []any:
		for i, val := range x {
			if err := checkURLFields(val, fmt.Sprintf("%s[%d]", path, i)); err != nil {
				return err
			}
		}
	}
	return nil
}

// safeLink: empty, a site path ("/x", not "//host" or "/\host"), or an
// absolute http(s) URL with a host.
func safeLink(s string) bool {
	s = strings.TrimSpace(s)
	if s == "" {
		return true
	}
	if strings.HasPrefix(s, "/") {
		return !strings.HasPrefix(s, "//") && !strings.ContainsAny(s, "\\\t\n\r")
	}
	u, err := url.Parse(s)
	return err == nil && (u.Scheme == "https" || u.Scheme == "http") && u.Host != "" && !strings.ContainsAny(s, "\t\n\r")
}
