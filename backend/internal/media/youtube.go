package media

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// YouTube as a media source (EM 2026-12-22): only the 11-character video ID
// and an optional start second are stored, never the pasted URL.

var ytID = regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`)

// ErrNotYouTube: the text is not a YouTube video link we accept.
var ErrNotYouTube = errors.New("youtube: not a youtube.com/watch, youtu.be, /shorts or music.youtube.com link")

// ValidYouTubeID reports whether id has the shape of a YouTube video ID.
func ValidYouTubeID(id string) bool { return ytID.MatchString(id) }

// ParseYouTube extracts the video ID and the start second from
// youtube.com/watch?v=, youtu.be/, youtube.com/shorts/ and
// music.youtube.com links (https or http, with or without www/m).
func ParseYouTube(raw string) (id string, start int, err error) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.User != nil {
		return "", 0, ErrNotYouTube
	}
	host := strings.ToLower(u.Hostname())
	q := u.Query()
	switch host {
	case "youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com":
		switch {
		case u.Path == "/watch":
			id = q.Get("v")
		case strings.HasPrefix(u.Path, "/shorts/"):
			id = strings.Trim(strings.TrimPrefix(u.Path, "/shorts/"), "/")
		}
	case "youtu.be":
		id = strings.Trim(u.Path, "/")
	}
	if !ValidYouTubeID(id) {
		return "", 0, ErrNotYouTube
	}
	return id, parseStart(q.Get("t"), q.Get("start")), nil
}

// parseStart reads t=90, t=1m30s or start=90; anything else is 0.
func parseStart(t, startParam string) int {
	if n, err := strconv.Atoi(startParam); err == nil && n > 0 {
		return n
	}
	t = strings.TrimSuffix(t, "s")
	if n, err := strconv.Atoi(t); err == nil && n > 0 {
		return n
	}
	if d, err := time.ParseDuration(t + "s"); err == nil && d > 0 {
		return int(d.Seconds())
	}
	return 0
}

// YouTubeMeta is what oEmbed tells about a video.
type YouTubeMeta struct {
	Title   string
	Channel string
}

// ErrYouTubeUnavailable: oEmbed answered 401/403/404 (removed, private or
// embedding disabled).
var ErrYouTubeUnavailable = errors.New("youtube: video unavailable")

// oembedHost is the only host the server ever calls for YouTube (SSRF).
const oembedHost = "www.youtube.com"

// OEmbed asks https://www.youtube.com/oembed and nothing else: a fixed
// host, 5 s timeout, no redirects, at most 64 KB of answer.
type OEmbed struct {
	Client *http.Client
	// Base is for tests only (an httptest server); empty in production.
	Base string
}

// NewOEmbed returns the production client.
func NewOEmbed() *OEmbed {
	return &OEmbed{Client: &http.Client{
		Timeout: 5 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return errors.New("youtube: redirects are not followed")
		},
	}}
}

// Lookup returns the title and channel of a video by its ID.
func (o *OEmbed) Lookup(ctx context.Context, id string) (YouTubeMeta, error) {
	if !ValidYouTubeID(id) {
		return YouTubeMeta{}, ErrNotYouTube
	}
	base := "https://" + oembedHost + "/oembed"
	if o.Base != "" {
		base = o.Base
	}
	u, err := url.Parse(base)
	if err != nil {
		return YouTubeMeta{}, err
	}
	if o.Base == "" && (u.Scheme != "https" || u.Host != oembedHost) {
		return YouTubeMeta{}, errors.New("youtube: oembed host not allowed")
	}
	q := url.Values{"format": {"json"}, "url": {"https://www.youtube.com/watch?v=" + id}}
	u.RawQuery = q.Encode()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return YouTubeMeta{}, err
	}
	res, err := o.Client.Do(req)
	if err != nil {
		return YouTubeMeta{}, fmt.Errorf("youtube: oembed: %w", err)
	}
	defer func() { _ = res.Body.Close() }()
	switch {
	case res.StatusCode == http.StatusUnauthorized || res.StatusCode == http.StatusForbidden || res.StatusCode == http.StatusNotFound:
		return YouTubeMeta{}, ErrYouTubeUnavailable
	case res.StatusCode != http.StatusOK:
		return YouTubeMeta{}, fmt.Errorf("youtube: oembed status %d", res.StatusCode)
	}
	var v struct {
		Title      string `json:"title"`
		AuthorName string `json:"author_name"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 64<<10)).Decode(&v); err != nil {
		return YouTubeMeta{}, fmt.Errorf("youtube: oembed answer: %w", err)
	}
	return YouTubeMeta{Title: v.Title, Channel: v.AuthorName}, nil
}
