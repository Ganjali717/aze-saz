// Response types for the public API (docs/api/openapi.yaml). Only the fields
// the UI reads; unknown facts arrive as null and are shown as unknown.

export type SourceStatus = 'confirmed' | 'checking' | 'oral' | 'disputed';
export type Rights = 'open' | 'portal_only' | 'abstract_open' | 'restricted' | 'pending' | 'unknown' | 'biblio_only';

export interface Editorial {
  sourceStatus: SourceStatus;
  rights: Rights;
  isSample: boolean;
  // Only in development and staging, for unpublished (imported) records.
  isDraft?: boolean;
  updatedAt: string;
  /** The main picture; absent when there is none for this visitor. */
  image?: Picture;
}

export interface Picture {
  srcs: { url: string; mime: string; width: number }[];
  alt: string;
  caption: string;
  focus?: { x: number; y: number };
  crop?: { x: number; y: number; w: number; h: number };
  author: string | null;
  license: string | null;
  licenseUrl: string | null;
  sourceUrl: string | null;
}

export interface PlaceRef {
  slug: string;
  name: string;
  level: 'mahal' | 'rayon' | 'kend';
}

export interface AshiqRef {
  slug: string;
  displayName: string;
  glyph: string;
  sourceStatus: SourceStatus;
  isSample: boolean;
}

/** What a tie between an ashiq and a tune rests on. */
export interface TieSource {
  source?: { title: string; citation: string | null; url: string | null };
  page?: string;
}

export interface LinkedAshiq extends AshiqRef, TieSource {
  relation: string;
  relationStatus: SourceStatus;
}

export interface HavaRef {
  slug: string;
  name: string;
}

export interface AshiqCard extends Editorial {
  id: string;
  slug: string;
  displayName: string;
  name: string;
  role: string;
  period: string | null;
  genres: string[];
  glyph: string;
  places: PlaceRef[]; // most specific first, up to the mahal
  birthYear?: number | null;
  deathYear?: number | null;
}

export interface HavaCard extends Editorial {
  id: string;
  slug: string;
  name: string;
  group: string | null;
  features: string[];
  durationSec: number | null;
  tuning: string | null;
  poemForm: string | null;
  region: string | null;
  ashiqs: LinkedAshiq[];
}

export interface MediaFiles {
  audio?: { url: string; mime: string; durationSec: number; peaks: number[] | null };
  video?: { hls: string; poster?: string; width: number; height: number; durationSec: number };
  images?: { url: string; mime: string; width: number }[];
  youtubePoster?: string;
}

export interface MediaCard extends Editorial {
  id: string;
  slug: string;
  title: string;
  type: string;
  kind: string;
  durationSec: number | null;
  ashiqs: AshiqRef[];
  havas: HavaRef[];
  // Attribution (M3.5) and playable files for the visitor's rights.
  license?: string | null;
  licenseUrl?: string | null;
  author?: string | null;
  sourceUrl?: string | null;
  files?: MediaFiles;
  // Played from YouTube instead of a file (open material only).
  youtube?: YouTubeRef;
}

export interface YouTubeRef {
  id: string;
  start?: number;
  title?: string;
  channel?: string;
}

export interface Publication extends Editorial {
  id: string;
  slug: string;
  title: string;
  type: string;
  authors: string[];
  year: number | null;
  field: string | null;
  /** The full text can be read on the site; `download`: also taken away. */
  pdf?: { bytes: number; download: boolean };
}

/** A publication of the page of an ashiq: written by them, or about them. */
export interface LinkedPublication extends Publication {
  relation: 'author_of' | 'about';
}

export interface News extends Editorial {
  id: string;
  slug: string;
  title: string;
  category: string;
  date: string | null;
  lead: string;
}

/** «Həftənin aşığı» of the home page. */
export interface AshiqOfWeek {
  week: string;
  ashiq: AshiqCard;
  bio: string;
  poem: { slug: string; title: string; text: string; whole: boolean } | null;
  hava: HavaCard | null;
  recording: MediaCard | null;
}

export interface Home {
  ashiqs: AshiqCard[];
  havas: HavaCard[];
  havaOfWeek: HavaCard | null;
  ashiqOfWeek?: AshiqOfWeek | null;
  publications: Publication[];
  media: MediaCard[];
  news: News[];
  counts: Record<string, number>;
  verses?: Verse[];
}

/** The beginning of a poem («Günün misrası»). */
export interface Verse {
  lines: string[];
  slug: string;
  title: string;
  author: { displayName: string } | null;
}

export interface InstrumentPart {
  key: string;
  name: string;
  description: string | null;
}

export interface Instrument extends Editorial {
  id: string;
  slug: string;
  name: string;
  altNames: string[];
  summary: string | null;
  description: string | null;
  history: string | null;
  tradition: string | null;
  strings: number | null;
  frets: number | null;
  parts: InstrumentPart[];
  images: string[];
}

export interface InstrumentDetail extends Instrument, RichView {
  ashiqs: AshiqCard[];
  havas: HavaCard[];
  media: MediaCard[];
  sources: Source[];
}

export interface FacetValue {
  value: string;
  count: number;
}

// Keyset-paginated list (ARCHITECTURE §6): facets are disjunctive — counts
// for a facet ignore that facet's own filter.
export interface ListPage<T> {
  items: T[];
  total: number;
  facets: Record<string, FacetValue[]>;
  nextCursor: string | null;
}

// Short reference by slug and title (instruments, prev/next links).
export interface NamedRef {
  slug: string;
  title: string;
}

export interface AshiqDetail extends AshiqCard, RichView {
  letter: string;
  altNames: string[];
  birthYear: number | null;
  deathYear: number | null;
  bio: string | null;
  portrait: string | null;
  teachers: LinkedAshiq[];
  students: LinkedAshiq[];
  family: LinkedAshiq[];
  instruments: NamedRef[];
  counts: { poems: number; havas: number; media: number; publications: number; sources: number; links: number };
}

export type HavaRelation = 'created' | 'performed' | 'attributed';

export interface LinkedHava extends HavaCard, TieSource {
  relation: HavaRelation;
  relationStatus: SourceStatus;
}

export interface PoemText {
  original: string | null;
  transcription: string | null;
  normalized: string | null;
  published: string | null;
  variants: { sourceId: string; text: string }[];
}

export interface Poem extends Editorial {
  id: string;
  slug: string;
  title: string;
  genre: string;
  topic: string | null;
  isEpic: boolean;
  chapters: string[];
  text: PoemText;
  author: AshiqRef | null;
  hava: HavaRef | null;
}

export interface Source extends Editorial {
  id: string;
  title: string;
  type: string | null;
  citation: string | null;
  url: string | null;
}

export interface Lineage {
  nodes: AshiqCard[];
  edges: {
    from: string;
    to: string;
    type: 'teacher_of' | 'family_of' | 'peer_of';
    status: SourceStatus;
    page?: string | null;
    years?: string | null;
    source: { title: string; citation: string | null; url: string | null } | null;
  }[];
  /** Rows the editors have fixed in the whole tree, by slug. */
  pins?: Record<string, number>;
}

export interface Place extends Editorial {
  id: string;
  slug: string;
  name: string;
  historicalName: string | null;
  modernName: string | null;
  level: 'mahal' | 'rayon' | 'kend';
  parentId: string | null;
  mapX: number | null;
  mapY: number | null;
  altNames: string[];
  lat: number | null;
  lon: number | null;
  chain: PlaceRef[];
}

export interface HavaDetail extends HavaCard, RichView {
  altNames: string[];
  mode: string | null;
  meter: string | null;
  origin: string | null;
  description: string | null;
  instruments: NamedRef[];
  counts: { recordings: number; notations: number; poems: number; publications: number; sources: number };
  prev: HavaRef | null;
  next: HavaRef | null;
}

export interface Notation extends Editorial {
  id: string;
  slug: string;
  title: string;
  havaId: string;
  note: string | null;
  hava?: HavaRef;
}

export interface RefKind {
  kind: string;
  id: string;
}

export interface PublicationDetail extends Publication, RichView {
  abstract: string | null;
  meta: Record<string, unknown>;
  about: RefKind[];
  ashiqs?: AshiqRef[];
  /** The ashiqs who wrote it. */
  authorAshiqs?: AshiqRef[];
  sources: Source[];
}

export interface MediaDetail extends MediaCard {
  recordedAt: string | null;
  transcript: string | null;
}

export interface ArchiveItem extends Editorial {
  id: string;
  slug: string;
  title: string;
  type: string;
  glyph: string;
  description: string | null;
  date: string | null;
}

export interface ArchiveDetail extends ArchiveItem, RichView {
  prev: NamedRef | null;
  next: NamedRef | null;
}

export interface Lesson extends Editorial {
  id: string;
  slug: string;
  title: string;
  category: string;
  level: string | null;
  steps: string[];
}

export interface NewsDetail extends News, RichView {
  body: string | null;
  prev: NamedRef | null;
  next: NamedRef | null;
  other: News[];
}

export interface PlaceDetail extends Place {
  children: PlaceRef[];
  ashiqs: AshiqCard[];
  sources: Source[];
}

export interface Page extends Editorial, RichView {
  id: string;
  slug: string;
  section: 'goyce' | 'haqqinda';
  title: string;
  order: number;
  lead: string | null;
  body: string | null;
  facts: PageFact[];
  lists: PageList[];
}

export interface PageFact {
  topic: string | null;
  text: string;
  sources: string[];
}

export interface PageList {
  key: string;
  title: string;
  items: string[];
  source: string | null;
}

// A licensed Wikimedia picture (M1.6): shown with author, licence and source.
export interface WikiImage extends Editorial {
  id: string;
  slug: string;
  title: string;
  file: string;
  url: string;
  pageUrl: string | null;
  author: string | null;
  licenses: string[];
  taken: string | null;
  subject: string | null;
}

export type SearchCategory = 'ashiq' | 'hava' | 'sheir' | 'kitab' | 'meqale' | 'muhit' | 'yer' | 'media' | 'ders';

export interface SearchHit {
  kind: string;
  slug: string;
  title: string;
  subtitle: string | null;
  isSample: boolean;
}

export interface SearchResult {
  query: string;
  type: string | null;
  total: number;
  groups: { category: SearchCategory; total: number; items: SearchHit[] }[];
}

/** A node of a formatted text (RichView in openapi.yaml). */
export interface RichNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: RichNode[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  text?: string;
}

/** The formatted long text of a detail page; absent = the plain field. */
export interface RichView {
  rich?: Record<string, RichNode>;
  richMedia?: MediaCard[];
  richSources?: Source[];
}
