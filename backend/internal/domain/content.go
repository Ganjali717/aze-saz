package domain

import (
	"slices"
	"strings"
)

// LocalizedText is a UI label in the portal languages. Only Azerbaijani is
// required; missing translations fall back to it on the client.
type LocalizedText struct {
	AZ string  `json:"az"`
	EN *string `json:"en"`
	RU *string `json:"ru"`
}

// TaxonomyKind names an editable reference list (TZ v2: every list has "Digər").
type TaxonomyKind string

const (
	TaxPoemGenre      TaxonomyKind = "poem_genre"
	TaxPubType        TaxonomyKind = "pub_type"
	TaxArchiveType    TaxonomyKind = "archive_type"
	TaxNewsCategory   TaxonomyKind = "news_category"
	TaxMediaType      TaxonomyKind = "media_type"
	TaxLessonCategory TaxonomyKind = "lesson_category"
)

// TaxonomyKinds lists every reference list.
var TaxonomyKinds = []TaxonomyKind{
	TaxPoemGenre, TaxPubType, TaxArchiveType, TaxNewsCategory, TaxMediaType, TaxLessonCategory,
}

// Taxonomy is one term of a reference list. The IsOther term ("Digər") is
// always ordered last.
type Taxonomy struct {
	Kind    TaxonomyKind  `json:"kind"`
	Slug    string        `json:"slug"`
	Label   LocalizedText `json:"label"`
	Order   int           `json:"order"`
	IsOther bool          `json:"isOther"`
}

// PlaceLevel is a level of the geographic hierarchy (TZ v2 §3.B).
type PlaceLevel string

const (
	LevelMahal PlaceLevel = "mahal"
	LevelRayon PlaceLevel = "rayon"
	LevelKend  PlaceLevel = "kend"
)

// Place is a historical place. Levels may be skipped: a village can sit
// directly under the mahal while the rayon is unknown.
type Place struct {
	Editorial
	ID         string     `json:"id"`
	Slug       string     `json:"slug"`
	Name       string     `json:"name"`
	SortKey    string     `json:"-"`
	HistName   *string    `json:"historicalName"`
	ModernName *string    `json:"modernName"`
	AltNames   []string   `json:"altNames"`
	Level      PlaceLevel `json:"level"`
	ParentID   *string    `json:"parentId"`
	MapX       *float64   `json:"mapX"`
	MapY       *float64   `json:"mapY"`
	// Lat and Lon are WGS84 coordinates (Wikidata), shown as text until the
	// interactive map exists.
	Lat *float64 `json:"lat"`
	Lon *float64 `json:"lon"`
}

// AshiqRole is the artist's standing in the tradition.
type AshiqRole string

const (
	RoleUstad    AshiqRole = "ustad"
	RoleSenetkar AshiqRole = "senetkar"
	RoleIfaci    AshiqRole = "ifaci"
)

// Ashiq is an artist of the school. DisplayName carries the "Aşıq" title;
// Name, SortKey and Letter are derived from the name without it.
type Ashiq struct {
	Editorial
	ID          string    `json:"id"`
	Slug        string    `json:"slug"`
	DisplayName string    `json:"displayName"`
	Name        string    `json:"name"`
	SortKey     string    `json:"-"`
	Letter      string    `json:"letter"`
	AltNames    []string  `json:"altNames"`
	Role        AshiqRole `json:"role"`
	Period      string    `json:"period"`
	PlaceID     *string   `json:"placeId"`
	Genres      []string  `json:"genres"`
	Glyph       string    `json:"glyph"`
	BirthYear   *int      `json:"birthYear"`
	DeathYear   *int      `json:"deathYear"`
	Bio         *string   `json:"bio"`
	Portrait    *string   `json:"portrait"`
}

// HavaFeature is a kind of material the editors declare for a hava.
type HavaFeature string

const (
	FeatAudio     HavaFeature = "audio"
	FeatVideo     HavaFeature = "video"
	FeatNotation  HavaFeature = "notation"
	FeatScholarly HavaFeature = "scholarly"
)

// Hava is a tune of the ashiq repertoire.
type Hava struct {
	Editorial
	ID          string        `json:"id"`
	Slug        string        `json:"slug"`
	Name        string        `json:"name"`
	SortKey     string        `json:"-"`
	AltNames    []string      `json:"altNames"`
	Group       string        `json:"group"`
	Features    []HavaFeature `json:"features"`
	DurationSec *int          `json:"durationSec"`
	Mode        *string       `json:"mode"`
	Meter       *string       `json:"meter"`
	Origin      *string       `json:"origin"`
	Description *string       `json:"description"`
	// Tuning is the saz tuning (kök / pərdə), PoemForm the verse form sung on
	// the tune, Region the place the tune is tied to (e.g. "Göyçə").
	Tuning   *string `json:"tuning"`
	PoemForm *string `json:"poemForm"`
	Region   *string `json:"region"`
}

// PoemText holds the four layers of a poem text (TZ §6) plus source variants.
type PoemText struct {
	Original      *string       `json:"original"`
	Transcription *string       `json:"transcription"`
	Normalized    *string       `json:"normalized"`
	Published     *string       `json:"published"`
	Variants      []PoemVariant `json:"variants"`
}

// Empty reports that no layer and no variant has a word in it.
func (t PoemText) Empty() bool {
	for _, s := range []*string{t.Original, t.Transcription, t.Normalized, t.Published} {
		if s != nil && strings.TrimSpace(*s) != "" {
			return false
		}
	}
	return !slices.ContainsFunc(t.Variants, func(v PoemVariant) bool { return strings.TrimSpace(v.Text) != "" })
}

// PoemVariant is the text of a poem as one source gives it.
type PoemVariant struct {
	SourceID string `json:"sourceId"`
	Text     string `json:"text"`
}

// Poem is a poem or an epic (dastan).
type Poem struct {
	Editorial
	ID       string   `json:"id"`
	Slug     string   `json:"slug"`
	Title    string   `json:"title"`
	SortKey  string   `json:"-"`
	Genre    string   `json:"genre"`
	Topic    *string  `json:"topic"`
	IsEpic   bool     `json:"isEpic"`
	Chapters []string `json:"chapters"`
	Text     PoemText `json:"text"`
}

// Publication is a bibliographic record of the scholarly library.
type Publication struct {
	Editorial
	ID       string         `json:"id"`
	Slug     string         `json:"slug"`
	Title    string         `json:"title"`
	SortKey  string         `json:"-"`
	Type     string         `json:"type"`
	Authors  []string       `json:"authors"`
	Year     *int           `json:"year"`
	Field    *string        `json:"field"`
	Abstract *string        `json:"abstract"`
	Meta     map[string]any `json:"meta"`
	// PDFMediaID is for the editors; the service takes it out of every
	// public answer and tells in PDF what the visitor may do.
	PDFMediaID *string         `json:"pdfMediaId,omitempty"`
	PDF        *PublicationPDF `json:"pdf,omitempty"`
}

// PublicationPDF says that the full text can be read on the site.
type PublicationPDF struct {
	Bytes int64 `json:"bytes"`
	// Download: open rights; otherwise it is read here only.
	Download bool `json:"download"`
}

// PDFRights says what a visitor may do with the PDF of a publication: read
// it here with open and portal_only rights, download it with open ones. Of
// the rights of the two records the stricter count.
func PDFRights(p Publication, m MediaAsset) (read, download bool) {
	served := func(r Rights) bool { return r == RightsOpen || r == RightsPortalOnly }
	read = m.Kind == MediaDocument && m.Workflow != WfArchived && served(p.Rights) && served(m.Rights)
	return read, read && p.Rights == RightsOpen && m.Rights == RightsOpen
}

// MediaKind is the physical kind of a media asset.
type MediaKind string

const (
	MediaAudio MediaKind = "audio"
	MediaVideo MediaKind = "video"
	MediaImage MediaKind = "image"
	// MediaDocument is a PDF.
	MediaDocument MediaKind = "document"
)

// MediaAsset is an audio, video or image record. File locations are not part
// of the public model: playback goes through signed URLs (ARCHITECTURE §8).
type MediaAsset struct {
	Editorial
	ID          string    `json:"id"`
	Slug        string    `json:"slug"`
	Title       string    `json:"title"`
	SortKey     string    `json:"-"`
	Type        string    `json:"type"`
	Kind        MediaKind `json:"kind"`
	DurationSec *int      `json:"durationSec"`
	RecordedAt  *string   `json:"recordedAt"`
	Transcript  *string   `json:"transcript"`
	// Attribution (M3.5): every file needs its licence, author and source.
	License    *string `json:"license"`
	LicenseURL *string `json:"licenseUrl"`
	Author     *string `json:"author"`
	SourceURL  *string `json:"sourceUrl"`
	// YouTube instead of an uploaded file (open material only): the video
	// ID, start second and oEmbed metadata; never the pasted link.
	YouTube *YouTubeRef `json:"youtube,omitempty"`
	// Files is filled by the API with playable URLs for the visitor's
	// rights (never for restricted material, never an original).
	Files *MediaFiles `json:"files,omitempty"`
}

// YouTubeRef is a media item played from YouTube (youtube-nocookie embed).
type YouTubeRef struct {
	ID          string `json:"id"`
	Start       int    `json:"start,omitempty"`
	Title       string `json:"title,omitempty"`
	Channel     string `json:"channel,omitempty"`
	Unavailable bool   `json:"unavailable,omitempty"`
	CheckedAt   string `json:"checkedAt,omitempty"`
}

// MediaFiles are the web versions of a media item, as URLs.
type MediaFiles struct {
	Audio  *AudioFile `json:"audio,omitempty"`
	Video  *VideoFile `json:"video,omitempty"`
	Images []ImageSrc `json:"images,omitempty"`
	// YouTubePoster is our copy of the video's cover; absent until the media
	// worker has made it (the site then shows its own neutral poster).
	YouTubePoster string `json:"youtubePoster,omitempty"`
}

// AudioFile is the AAC version with its waveform.
type AudioFile struct {
	URL         string    `json:"url"`
	Mime        string    `json:"mime"`
	DurationSec float64   `json:"durationSec"`
	Peaks       []float64 `json:"peaks"`
}

// VideoFile is the HLS master playlist and the poster.
type VideoFile struct {
	HLS         string  `json:"hls"`
	Poster      string  `json:"poster,omitempty"`
	Width       int     `json:"width"`
	Height      int     `json:"height"`
	DurationSec float64 `json:"durationSec"`
}

// ImageSrc is one width of a picture.
type ImageSrc struct {
	URL   string `json:"url"`
	Mime  string `json:"mime"`
	Width int    `json:"width"`
}

// MediaFile is one stored object of a media item (role: original, audio,
// hls, poster, image; variant: e.g. 480p, 640.webp).
type MediaFile struct {
	MediaID     string
	Role        string
	Variant     string
	Bucket      string
	Key         string
	Mime        string
	Bytes       int64
	Width       int
	Height      int
	DurationSec float64
	Peaks       []float64
}

// Notation is a score of a hava.
type Notation struct {
	Editorial
	ID      string  `json:"id"`
	Slug    string  `json:"slug"`
	Title   string  `json:"title"`
	SortKey string  `json:"-"`
	HavaID  string  `json:"havaId"`
	Note    *string `json:"note"`
}

// ArchiveItem is a manuscript, photo, document or other archival record.
type ArchiveItem struct {
	Editorial
	ID          string  `json:"id"`
	Slug        string  `json:"slug"`
	Title       string  `json:"title"`
	SortKey     string  `json:"-"`
	Type        string  `json:"type"`
	Glyph       string  `json:"glyph"`
	Description *string `json:"description"`
	Date        *string `json:"date"`
}

// Lesson is a learning unit; progress is kept in the browser.
type Lesson struct {
	Editorial
	ID       string   `json:"id"`
	Slug     string   `json:"slug"`
	Title    string   `json:"title"`
	SortKey  string   `json:"-"`
	Category string   `json:"category"`
	Level    string   `json:"level"`
	Steps    []string `json:"steps"`
}

// News is a news item. Date is null until the editors set it.
type News struct {
	Editorial
	ID       string  `json:"id"`
	Slug     string  `json:"slug"`
	Title    string  `json:"title"`
	SortKey  string  `json:"-"`
	Category string  `json:"category"`
	Date     *string `json:"date"`
	Lead     string  `json:"lead"`
	Body     *string `json:"body"`
}

// PageSection groups content pages.
type PageSection string

const (
	SectionGoyce    PageSection = "goyce"
	SectionHaqqinda PageSection = "haqqinda"
)

// Page is a text page of the Göyçə or Haqqında sections.
type Page struct {
	Editorial
	ID      string      `json:"id"`
	Slug    string      `json:"slug"`
	Section PageSection `json:"section"`
	Title   string      `json:"title"`
	SortKey string      `json:"-"`
	Order   int         `json:"order"`
	Lead    *string     `json:"lead"`
	Body    *string     `json:"body"`
	// Facts are short statements, each with its own sources (footnotes);
	// Lists are named lists (e.g. villages of a census).
	Facts []PageFact `json:"facts"`
	Lists []PageList `json:"lists"`
}

// PageFact is one sourced statement of a page.
type PageFact struct {
	Topic   *string  `json:"topic"`
	Text    string   `json:"text"`
	Sources []string `json:"sources"`
}

// PageList is a named list of a page with the source it comes from.
type PageList struct {
	Key    string   `json:"key"`
	Title  string   `json:"title"`
	Items  []string `json:"items"`
	Source *string  `json:"source"`
}

// Image is a licensed picture hosted on Wikimedia (Commons or Wikipedia).
// URL is the Wikimedia address or, after "api media research", our copy in the
// public bucket; the portal always shows author, licence and source page with it.
type Image struct {
	Editorial
	ID       string   `json:"id"`
	Slug     string   `json:"slug"`
	Title    string   `json:"title"`
	SortKey  string   `json:"-"`
	File     string   `json:"file"`
	URL      string   `json:"url"`
	PageURL  *string  `json:"pageUrl"`
	Author   *string  `json:"author"`
	Licenses []string `json:"licenses"`
	Taken    *string  `json:"taken"`
	// Subject says what the picture shows: an ashiq id ("ashiq-…") or a
	// free-text place label ("place:Göyçə gölü").
	Subject *string `json:"subject"`
}

// Source is a bibliographic or oral source that backs facts and relations.
type Source struct {
	Editorial
	ID       string  `json:"id"`
	Title    string  `json:"title"`
	SortKey  string  `json:"-"`
	Type     *string `json:"type"`
	Citation *string `json:"citation"`
	URL      *string `json:"url"`
}

// GlossaryTerm is an entry of the terminology dictionary (TZ §14).
type GlossaryTerm struct {
	Editorial
	ID         string  `json:"id"`
	Slug       string  `json:"slug"`
	Term       string  `json:"term"`
	SortKey    string  `json:"-"`
	Definition *string `json:"definition"`
}

// InstrumentPart is a named part of an instrument, linked to the saz diagram
// on the home page by Key.
type InstrumentPart struct {
	Key         string  `json:"key"`
	Name        string  `json:"name"`
	Description *string `json:"description"`
}

// Instrument is an entry of the "Aşıq alətləri" catalogue.
type Instrument struct {
	Editorial
	ID       string   `json:"id"`
	Slug     string   `json:"slug"`
	Name     string   `json:"name"`
	SortKey  string   `json:"-"`
	AltNames []string `json:"altNames"`
	// Summary is the one line of its card.
	Summary     *string          `json:"summary"`
	Description *string          `json:"description"`
	History     *string          `json:"history"`
	Tradition   *string          `json:"tradition"`
	Strings     *int             `json:"strings"`
	Frets       *int             `json:"frets"`
	Parts       []InstrumentPart `json:"parts"`
	Images      []string         `json:"images"`
}

// AshiqWeek is the ashiq of one week; Week is its Monday in Baku.
type AshiqWeek struct {
	Week    string `json:"week"`
	AshiqID string `json:"ashiqId"`
	// Pinned: an editor chose, not the rotation.
	Pinned bool `json:"pinned"`
}

// AshiqWeeks is the history and the pins of «Həftənin aşığı», oldest first,
// and the ashiqs that are out of its rotation.
type AshiqWeeks struct {
	Weeks    []AshiqWeek
	Excluded []string
}

// Featured holds the editors' manual selection for the home page.
type Featured struct {
	AshiqIDs   []string    `json:"ashiqIds"`
	HavaIDs    []string    `json:"havaIds"`
	HavaOfWeek *HavaOfWeek `json:"havaOfWeek"`
}

// HavaOfWeek is the featured tune with an optional display window.
type HavaOfWeek struct {
	HavaID string  `json:"havaId"`
	From   *string `json:"from"`
	To     *string `json:"to"`
}
