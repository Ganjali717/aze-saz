package media

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// WikimediaUserAgent follows the Wikimedia User-Agent policy: it names the
// tool and how to reach its owner.
const WikimediaUserAgent = "GoycePortal/1.0 (Göyçə Aşıq Məktəbi heritage portal; +https://github.com/Ganjali717/aze-saz)"

// The only addresses the server asks about Wikimedia files: Commons and, for
// files that were never moved there, the Azerbaijani Wikipedia (EM 23.12).
const (
	commonsAPI     = "https://commons.wikimedia.org/w/api.php"
	azWikipediaAPI = "https://az.wikipedia.org/w/api.php"
)

const (
	commonsBatch = 50   // titles in one API request (the API limit)
	commonsWidth = 1920 // rendered width asked for; one of Wikimedia's standard sizes
)

// ErrNoRender: Commons has the vector file but gave no raster rendering.
var ErrNoRender = errors.New("commons: no PNG rendering of the SVG")

// CommonsImage is where a Commons picture can be downloaded.
type CommonsImage struct {
	URL      string // the original
	ThumbURL string // at most 1920 px wide; for SVG a PNG rendering
	MIME     string // of the original
	License  string // machine name (cc-by-sa-4.0, pd, …) or the short name
	NonFree  bool   // fair use and the like, as the wiki marks it
}

// Free reports whether the file page names a free licence: public domain,
// CC0, CC BY or CC BY-SA. Anything else, NC, ND and a missing licence
// included, is not free. (extmetadata "Copyrighted" is "True" even for PD
// files of az.wikipedia, so it is not used.)
func (c CommonsImage) Free() bool {
	l := strings.ReplaceAll(strings.ToLower(strings.TrimSpace(c.License)), " ", "-")
	if c.NonFree || strings.Contains(l, "-nc") || strings.Contains(l, "-nd") {
		return false
	}
	return l == "pd" || l == "pdm" || strings.HasPrefix(l, "pd-") || strings.HasPrefix(l, "public-domain") ||
		strings.HasPrefix(l, "cc0") || l == "cc-zero" || l == "cc-by" || strings.HasPrefix(l, "cc-by-")
}

// Source is the address to download: the rendering when there is one. An
// SVG is never taken as it is.
func (c CommonsImage) Source() (string, error) {
	if c.MIME == "image/svg+xml" {
		u, err := url.Parse(c.ThumbURL)
		if err != nil || !strings.HasSuffix(strings.ToLower(u.Path), ".png") {
			return "", ErrNoRender
		}
		return c.ThumbURL, nil
	}
	if c.ThumbURL != "" {
		return c.ThumbURL, nil
	}
	return c.URL, nil
}

// Commons asks the Wikimedia Commons API about files: a fixed host, no
// redirects, at most 4 MB of answer.
type Commons struct {
	Client *http.Client
	api    string
	// Base is for tests only (an httptest server); empty in production.
	Base string
	// RetryWait replaces the wait after 429/503 in tests; 0 in production.
	RetryWait time.Duration
}

// NewCommons returns the production client of Wikimedia Commons.
func NewCommons() *Commons { return newCommons(commonsAPI) }

// NewAzWikipedia asks az.wikipedia.org, for files Commons does not have.
func NewAzWikipedia() *Commons { return newCommons(azWikipediaAPI) }

func newCommons(api string) *Commons {
	return &Commons{api: api, Client: &http.Client{
		Timeout: 30 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return errors.New("commons: redirects are not followed")
		},
	}}
}

// commonsTitle is the page title of a file as the API writes it.
func commonsTitle(file string) string {
	return "File:" + strings.ReplaceAll(strings.TrimSpace(file), "_", " ")
}

// Images looks files up by name (prop=imageinfo). The answer is keyed by the
// names given; a file Commons does not have is left out. At most 50 names.
func (c *Commons) Images(ctx context.Context, files []string) (map[string]CommonsImage, error) {
	if len(files) == 0 {
		return map[string]CommonsImage{}, nil
	}
	if len(files) > commonsBatch {
		return nil, fmt.Errorf("commons: %d titles, at most %d", len(files), commonsBatch)
	}
	titles := make([]string, len(files))
	for i, f := range files {
		if strings.TrimSpace(f) == "" || strings.ContainsAny(f, "|#<>[]{}\n") {
			return nil, fmt.Errorf("commons: %q is not a file name", f)
		}
		titles[i] = commonsTitle(f)
	}
	base := c.api
	if c.Base != "" {
		base = c.Base
	}
	body, err := c.get(ctx, base+"?"+url.Values{
		"action": {"query"}, "format": {"json"}, "formatversion": {"2"},
		"prop": {"imageinfo"}, "iiprop": {"url|mime|extmetadata"}, "iiextmetadatafilter": {"License|LicenseShortName|NonFree"}, "iiurlwidth": {strconv.Itoa(commonsWidth)},
		"titles": {strings.Join(titles, "|")},
	}.Encode())
	if err != nil {
		return nil, err
	}
	var v struct {
		Error *struct {
			Code string `json:"code"`
		} `json:"error"`
		Query *struct {
			Normalized []struct {
				From string `json:"from"`
				To   string `json:"to"`
			} `json:"normalized"`
			Pages []struct {
				Title     string `json:"title"`
				ImageInfo []struct {
					URL      string `json:"url"`
					ThumbURL string `json:"thumburl"`
					MIME     string `json:"mime"`
					// An object, or [] when the page has none of the fields.
					Ext json.RawMessage `json:"extmetadata"`
				} `json:"imageinfo"`
			} `json:"pages"`
		} `json:"query"`
	}
	if err := json.Unmarshal(body, &v); err != nil {
		return nil, fmt.Errorf("commons: answer: %w", err)
	}
	if v.Error != nil {
		return nil, fmt.Errorf("commons: api error %q", v.Error.Code)
	}
	if v.Query == nil {
		return nil, errors.New("commons: answer without query")
	}
	renamed := map[string]string{}
	for _, n := range v.Query.Normalized {
		renamed[n.From] = n.To
	}
	found := map[string]CommonsImage{}
	for _, p := range v.Query.Pages {
		if len(p.ImageInfo) > 0 {
			i := p.ImageInfo[0]
			found[p.Title] = CommonsImage{URL: i.URL, ThumbURL: i.ThumbURL, MIME: i.MIME}.withLicense(i.Ext)
		}
	}
	out := map[string]CommonsImage{}
	for i, f := range files {
		t := titles[i]
		if to, ok := renamed[t]; ok {
			t = to
		}
		if im, ok := found[t]; ok {
			out[f] = im
		}
	}
	return out, nil
}

// withLicense reads the licence fields of extmetadata; when they cannot be
// read the licence stays empty, which is not free.
func (c CommonsImage) withLicense(raw json.RawMessage) CommonsImage {
	var ext map[string]struct {
		Value any `json:"value"`
	}
	if json.Unmarshal(raw, &ext) != nil {
		return c
	}
	text := func(k string) string {
		if v := ext[k].Value; v != nil {
			return strings.TrimSpace(fmt.Sprint(v))
		}
		return ""
	}
	if c.License = text("License"); c.License == "" {
		c.License = text("LicenseShortName")
	}
	nf := strings.ToLower(text("NonFree"))
	c.NonFree = nf != "" && nf != "false" && nf != "0"
	return c
}

// get waits as told after 429/503 (at most 30 s) and tries three times.
func (c *Commons) get(ctx context.Context, address string) ([]byte, error) {
	var status int
	for attempt := range 3 {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
		if err != nil {
			return nil, err
		}
		req.Header.Set("User-Agent", WikimediaUserAgent)
		res, err := c.Client.Do(req)
		if err != nil {
			return nil, fmt.Errorf("commons: %w", err)
		}
		body, err := io.ReadAll(io.LimitReader(res.Body, 4<<20))
		_ = res.Body.Close()
		if err != nil {
			return nil, fmt.Errorf("commons: %w", err)
		}
		status = res.StatusCode
		if status == http.StatusOK {
			return body, nil
		}
		if (status != http.StatusTooManyRequests && status != http.StatusServiceUnavailable) || attempt == 2 {
			break
		}
		wait := 5 * time.Second
		if s, err := strconv.Atoi(res.Header.Get("Retry-After")); err == nil && s > 0 {
			wait = time.Duration(min(s, 30)) * time.Second
		}
		if c.RetryWait > 0 {
			wait = c.RetryWait
		}
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(wait):
		}
	}
	return nil, fmt.Errorf("commons: HTTP %d", status)
}
