package research

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// MediaSchema is the format of research/media/*.json (research/media/README.md).
const MediaSchema = "goyce-media-manifest/v1"

// MediaManifest is one research/media/*.json file.
type MediaManifest struct {
	Schema    string       `json:"schema"`
	Collected string       `json:"collected"`
	Collector string       `json:"collector"`
	Items     []MediaEntry `json:"items"`
	file      string
}

// MediaEntry is one recording of a manifest. YouTube entries become video
// cards played by the embedded player; commons and file entries go through
// the media pipeline into the object store.
type MediaEntry struct {
	Kind          string  `json:"kind"`   // audio | video | image
	Source        string  `json:"source"` // youtube | commons | file
	YouTubeID     string  `json:"youtubeId"`
	URL           string  `json:"url"`
	SourceURL     string  `json:"sourceUrl"`
	Title         string  `json:"title"`
	Type          string  `json:"type"` // media_type slug; empty → diger
	PerformerName *string `json:"performerName"`
	AshiqLinks    []struct {
		ID   string `json:"id"`
		Role string `json:"role"` // about | performed | featured
	} `json:"ashiqLinks"`
	HavaSlug    *string `json:"havaSlug"`
	HavaName    *string `json:"havaName"`
	Author      *string `json:"author"`
	Rights      string  `json:"rights"`
	License     string  `json:"license"`
	LicenseURL  *string `json:"licenseUrl"`
	LicenseNote *string `json:"licenseNote"`
	Relevance   *string `json:"relevance"`
	Note        *string `json:"note"`
}

// MediaTypes are the media_type slugs a manifest may name.
var MediaTypes = []string{"tarixi-sesyazma", "radio-ve-tv", "konsert", "musahibe", "ustad-dersi", "senedli-film", "diger"}

// ReadMediaManifests reads every *.json of dir that declares MediaSchema.
// A missing dir is no error: there is nothing to import.
func ReadMediaManifests(dir string) ([]MediaManifest, error) {
	files, err := filepath.Glob(filepath.Join(dir, "*.json"))
	if err != nil {
		return nil, err
	}
	sort.Strings(files)
	var out []MediaManifest
	for _, f := range files {
		b, err := os.ReadFile(f) // #nosec G304 -- research files of the repository
		if err != nil {
			return nil, err
		}
		var m MediaManifest
		if err := json.Unmarshal(b, &m); err != nil {
			return nil, fmt.Errorf("%s: %w", filepath.Base(f), err)
		}
		if m.Schema != MediaSchema {
			continue
		}
		m.file = filepath.Base(f)
		out = append(out, m)
	}
	return out, nil
}

// MediaDirs returns the research/media directories next to the given
// research packages (research/<package>/data), each once, plus any argument
// that is itself a media directory.
func MediaDirs(args []string) (pkgs, mediaDirs []string) {
	for _, a := range args {
		if filepath.Base(filepath.Clean(a)) == "media" {
			mediaDirs = append(mediaDirs, filepath.Clean(a))
			continue
		}
		pkgs = append(pkgs, a)
		d := filepath.Join(a, "..", "..", "media")
		if st, err := os.Stat(d); err == nil && st.IsDir() {
			mediaDirs = append(mediaDirs, filepath.Clean(d))
		}
	}
	slices.Sort(mediaDirs)
	return pkgs, slices.Compact(mediaDirs)
}

// ErrRefused marks an entry the importer will not take.
var ErrRefused = errors.New("refused")

// validate checks an entry: every entry needs its licence and its source;
// YouTube only for open material.
func (e MediaEntry) validate() error {
	refuse := func(why string) error { return fmt.Errorf("%w: %s", ErrRefused, why) }
	switch e.Kind {
	case "audio", "video", "image":
	default:
		return refuse("kind must be audio, video or image")
	}
	if strings.TrimSpace(e.Title) == "" {
		return refuse("no title")
	}
	if strings.TrimSpace(e.License) == "" {
		return refuse("no license")
	}
	if strings.TrimSpace(e.SourceURL) == "" {
		return refuse("no sourceUrl")
	}
	if e.Type != "" && !slices.Contains(MediaTypes, e.Type) {
		return refuse("unknown type " + e.Type)
	}
	switch e.Source {
	case "youtube":
		if !media.ValidYouTubeID(e.YouTubeID) {
			return refuse("youtubeId is not a YouTube video ID")
		}
		if e.Kind == "image" {
			return refuse("a YouTube entry is audio or video")
		}
		if e.Rights != "public" && e.Rights != string(domain.RightsOpen) {
			return refuse("YouTube only for public (open) material")
		}
	case "commons", "file":
		if strings.TrimSpace(e.URL) == "" {
			return refuse("no url")
		}
		if e.Author == nil || strings.TrimSpace(*e.Author) == "" {
			return refuse("no author")
		}
	default:
		return refuse("source must be youtube, commons or file")
	}
	for _, l := range e.AshiqLinks {
		if !slices.Contains([]string{"about", "performed", "featured"}, l.Role) {
			return refuse("ashiq role must be about, performed or featured")
		}
	}
	return nil
}

// MediaLookup answers what the database already holds.
type MediaLookup interface {
	Lookup
	// MediaByYouTube maps stored YouTube video IDs to their media item.
	MediaByYouTube(ctx context.Context, ids []string) (map[string]string, error)
	// HavasByName maps a folded hava name to the IDs of havas with that name.
	HavasByName(ctx context.Context, names []string) (map[string][]string, error)
}

// YouTubeLookup reads a video's title and channel (oEmbed); nil skips it.
type YouTubeLookup interface {
	Lookup(ctx context.Context, id string) (media.YouTubeMeta, error)
}

// MediaReport counts what a media import did.
type MediaReport struct {
	Created     int // new YouTube cards
	Existing    int // already stored (kept as the editors left them)
	Refused     int // entries without licence, source …
	Pending     int // commons/file entries: they need the media pipeline
	NoChannel   int // oEmbed gave no channel (left for the editor)
	Unresolved  int // ashiq or hava links that matched nothing (in the note)
	Relations   int
	RefusedWhy  []string
	PendingList []MediaEntry
}

// YouTubeCards turns the YouTube entries of the manifests into draft media
// items with their relations. Items already stored for the same video are
// left untouched, so an import never overwrites an editor's work.
func YouTubeCards(ctx context.Context, now time.Time, ms []MediaManifest, look MediaLookup, yt YouTubeLookup) (store.Dataset, MediaReport, error) {
	var d store.Dataset
	var rep MediaReport
	var entries []MediaEntry
	var origin []string
	seen := map[string]bool{}
	for _, m := range ms {
		for i, e := range m.Items {
			if err := e.validate(); err != nil {
				rep.Refused++
				rep.RefusedWhy = append(rep.RefusedWhy, fmt.Sprintf("%s #%d: %v", m.file, i+1, err))
				continue
			}
			if e.Source != "youtube" {
				rep.Pending++
				rep.PendingList = append(rep.PendingList, e)
				continue
			}
			if seen[e.YouTubeID] {
				rep.Existing++
				continue
			}
			seen[e.YouTubeID] = true
			entries = append(entries, e)
			origin = append(origin, fmt.Sprintf("research/media/%s (%s, %s)", m.file, m.Collector, m.Collected))
		}
	}
	if len(entries) == 0 {
		return d, rep, nil
	}
	ids := make([]string, len(entries))
	var refs []domain.Ref
	var havaSlugs, havaNames []string
	for i, e := range entries {
		ids[i] = e.YouTubeID
		for _, l := range e.AshiqLinks {
			refs = append(refs, domain.Ref{Kind: domain.KindAshiq, ID: l.ID})
		}
		if e.HavaSlug != nil {
			havaSlugs = append(havaSlugs, *e.HavaSlug)
		} else if e.HavaName != nil {
			havaNames = append(havaNames, search.Fold(*e.HavaName))
		}
	}
	stored, err := look.MediaByYouTube(ctx, ids)
	if err != nil {
		return d, rep, err
	}
	ashiqs, err := look.ExistingRefs(ctx, refs)
	if err != nil {
		return d, rep, err
	}
	// A link names the ashiq by its research id; a slug (with or without
	// the "ashiq-" prefix) is accepted too, as in the research import.
	var slugs []string
	for _, r := range refs {
		if !ashiqs[r] {
			slugs = append(slugs, strings.ToLower(r.ID), strings.ToLower(strings.TrimPrefix(r.ID, "ashiq-")))
		}
	}
	ashiqBySlug, err := look.SlugOwners(ctx, domain.KindAshiq, slugs)
	if err != nil {
		return d, rep, err
	}
	resolve := func(id string) (string, bool) {
		if ashiqs[domain.Ref{Kind: domain.KindAshiq, ID: id}] {
			return id, true
		}
		for _, s := range []string{strings.ToLower(id), strings.ToLower(strings.TrimPrefix(id, "ashiq-"))} {
			if owner, ok := ashiqBySlug[s]; ok {
				return owner, true
			}
		}
		return "", false
	}
	bySlug, err := look.SlugOwners(ctx, domain.KindHava, havaSlugs)
	if err != nil {
		return d, rep, err
	}
	byName, err := look.HavasByName(ctx, havaNames)
	if err != nil {
		return d, rep, err
	}
	for i, e := range entries {
		if _, ok := stored[e.YouTubeID]; ok {
			rep.Existing++
			continue
		}
		var notes []string
		ref := &domain.YouTubeRef{ID: e.YouTubeID, Title: e.Title}
		if yt != nil {
			meta, err := yt.Lookup(ctx, e.YouTubeID)
			switch {
			case errors.Is(err, media.ErrYouTubeUnavailable):
				ref.Unavailable = true
				notes = append(notes, "YouTube: video əlçatan deyil (oEmbed)")
			case err == nil:
				ref.Title, ref.Channel = meta.Title, meta.Channel
			}
		}
		if ref.Channel == "" {
			rep.NoChannel++
			notes = append(notes, "Kanal adı alınmadı (oEmbed) — redaktor müəllifi yoxlasın")
		}
		sum := sha256.Sum256([]byte(e.YouTubeID))
		slug := search.Slug(e.Title)
		if len(slug) > 60 {
			slug = strings.Trim(slug[:60], "-")
		}
		slug = strings.Trim(slug+"-yt-"+hex.EncodeToString(sum[:])[:8], "-")
		id := "media-" + slug
		typ := e.Type
		if typ == "" {
			typ = "diger"
		}
		lic := e.License
		src := "https://www.youtube.com/watch?v=" + e.YouTubeID
		var author *string
		if ref.Channel != "" {
			author = &ref.Channel
		}
		m := domain.MediaAsset{
			Editorial: domain.Editorial{Workflow: domain.WfDraft, SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, UpdatedAt: now.UTC()},
			ID:        id, Slug: slug, Title: e.Title, SortKey: search.SortKey(e.Title), Type: typ, Kind: domain.MediaKind(e.Kind),
			License: &lic, LicenseURL: e.LicenseURL, Author: author, SourceURL: &src, YouTube: ref,
		}
		me := domain.Ref{Kind: domain.KindMedia, ID: id}
		for _, l := range e.AshiqLinks {
			aid, ok := resolve(l.ID)
			a := domain.Ref{Kind: domain.KindAshiq, ID: aid}
			if !ok {
				rep.Unresolved++
				notes = append(notes, fmt.Sprintf("Aşıq bağlantısı tapılmadı: %s (%s)", l.ID, l.Role))
				continue
			}
			role := l.Role
			r := domain.Relation{ID: fmt.Sprintf("rel-yt-%s-%s-%s", l.Role, slug, aid), Status: domain.SrcChecking, Note: &role}
			if l.Role == "about" { // the video is about the ashiq
				r.Type, r.From, r.To = domain.RelAbout, me, a
			} else { // performed, featured: the ashiq takes part
				r.Type, r.From, r.To = domain.RelParticipant, a, me
			}
			d.Relations = append(d.Relations, r)
			rep.Relations++
		}
		var hava, havaLabel string
		switch {
		case e.HavaSlug != nil:
			hava, havaLabel = bySlug[strings.ToLower(*e.HavaSlug)], *e.HavaSlug
		case e.HavaName != nil:
			havaLabel = *e.HavaName
			if hs := byName[search.Fold(*e.HavaName)]; len(hs) == 1 {
				hava = hs[0]
			}
		}
		if hava != "" {
			d.Relations = append(d.Relations, domain.Relation{ID: fmt.Sprintf("rel-yt-hava-%s-%s", slug, hava), Type: domain.RelRecordingOf,
				From: me, To: domain.Ref{Kind: domain.KindHava, ID: hava}, Status: domain.SrcChecking})
			rep.Relations++
		} else if havaLabel != "" {
			rep.Unresolved++
			notes = append(notes, "Hava bağlantısı tapılmadı (və ya birmənalı deyil): "+havaLabel)
		}
		if e.PerformerName != nil && *e.PerformerName != "" {
			notes = append(notes, "İfaçılar (manifest): "+*e.PerformerName)
		}
		if e.Relevance != nil {
			notes = append(notes, "Aidiyyət: "+*e.Relevance)
		}
		if e.LicenseNote != nil {
			notes = append(notes, "Lisenziya qeydi: "+*e.LicenseNote)
		}
		if e.Note != nil && *e.Note != "" {
			notes = append(notes, "Qeyd: "+*e.Note)
		}
		notes = append(notes, "Mənbə: "+origin[i])
		note := strings.Join(notes, "\n")
		m.EditorNote = &note
		d.Media = append(d.Media, m)
		rep.Created++
	}
	return d, rep, nil
}
