// Package mediaurl signs and verifies goyce-media-v1 paths for portal_only
// media (docs/infra/media-url-signing.md). In production the Cloudflare
// Worker verifies; in development the API does (EM, M3.5).
package mediaurl

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const (
	version   = "goyce-media-v1"
	maxTTL    = 900 * time.Second
	clockSkew = 60 * time.Second
)

var segment = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$`)

// ErrInvalid is the single answer to any problem with a token (no hints).
var ErrInvalid = errors.New("mediaurl: invalid token")

// ParseSecret decodes MEDIA_HMAC_SECRET (base64url, ≥ 32 bytes).
func ParseSecret(s string) ([]byte, error) {
	b, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(s, "="))
	if err != nil || len(b) < 32 {
		return nil, errors.New("MEDIA_HMAC_SECRET must be at least 32 random bytes, base64url")
	}
	return b, nil
}

// ValidKey reports whether key fits the segment rules of the contract.
func ValidKey(key string) bool {
	if key == "" || len(key) > 512 {
		return false
	}
	for _, s := range strings.Split(key, "/") {
		if !segment.MatchString(s) || s == "." || s == ".." {
			return false
		}
	}
	return true
}

func scope(key string, depth int) (string, bool) {
	if depth == 0 {
		return key, true
	}
	parts := strings.Split(key, "/")
	if depth >= len(parts) || depth > 16 {
		return "", false
	}
	return strings.Join(parts[:depth], "/") + "/", true
}

func mac(secret []byte, sc string, exp int64, rights string) string {
	m := hmac.New(sha256.New, secret)
	m.Write([]byte(version + "\n" + sc + "\n" + strconv.FormatInt(exp, 10) + "\n" + rights))
	return base64.RawURLEncoding.EncodeToString(m.Sum(nil))
}

// Sign returns /v1/<depth>/<exp>/<rights>/<sig>/<key>.
func Sign(secret []byte, key string, depth int, exp int64, rights string) (string, error) {
	if !ValidKey(key) {
		return "", fmt.Errorf("mediaurl: bad key")
	}
	sc, ok := scope(key, depth)
	if !ok {
		return "", fmt.Errorf("mediaurl: bad depth")
	}
	return fmt.Sprintf("/v1/%d/%d/%s/%s/%s", depth, exp, rights, mac(secret, sc, exp, rights), key), nil
}

// Verify checks a path as the Worker does and returns the object key.
// Only rights=portal_only is served.
func Verify(secret []byte, path string, now time.Time) (string, error) {
	if strings.ContainsAny(path, "%\\") || strings.Contains(path, "//") {
		return "", ErrInvalid
	}
	parts := strings.SplitN(strings.TrimPrefix(path, "/"), "/", 6)
	if len(parts) != 6 || parts[0] != "v1" {
		return "", ErrInvalid
	}
	depth, err := strconv.Atoi(parts[1])
	if err != nil || depth < 0 || depth > 16 || strconv.Itoa(depth) != parts[1] {
		return "", ErrInvalid
	}
	if len(parts[2]) != 10 {
		return "", ErrInvalid
	}
	exp, err := strconv.ParseInt(parts[2], 10, 64)
	if err != nil {
		return "", ErrInvalid
	}
	rights, sig, key := parts[3], parts[4], parts[5]
	if rights != "portal_only" || len(sig) != 43 || !ValidKey(key) {
		return "", ErrInvalid
	}
	t := time.Unix(exp, 0)
	if !now.Before(t) || t.After(now.Add(maxTTL+clockSkew)) {
		return "", ErrInvalid
	}
	sc, ok := scope(key, depth)
	if !ok || !hmac.Equal([]byte(mac(secret, sc, exp, rights)), []byte(sig)) {
		return "", ErrInvalid
	}
	return key, nil
}
