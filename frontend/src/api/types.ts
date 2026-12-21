// Response types for the public API (docs/api/openapi.yaml). Only the fields
// the UI reads; unknown facts arrive as null and are shown as unknown.

export type SourceStatus = 'confirmed' | 'checking' | 'oral' | 'disputed';
export type Rights = 'open' | 'portal_only' | 'abstract_open' | 'restricted' | 'pending' | 'unknown' | 'biblio_only';

export interface Editorial {
  sourceStatus: SourceStatus;
  rights: Rights;
  isSample: boolean;
  updatedAt: string;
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

export interface LinkedAshiq extends AshiqRef {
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
}

export interface HavaCard extends Editorial {
  id: string;
  slug: string;
  name: string;
  group: string | null;
  features: string[];
  durationSec: number | null;
  ashiqs: LinkedAshiq[];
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
}

export interface Publication extends Editorial {
  id: string;
  slug: string;
  title: string;
  type: string;
  authors: string[];
  year: number | null;
  field: string | null;
}

export interface News extends Editorial {
  id: string;
  slug: string;
  title: string;
  category: string;
  date: string | null;
  lead: string;
}

export interface Home {
  ashiqs: AshiqCard[];
  havas: HavaCard[];
  havaOfWeek: HavaCard | null;
  publications: Publication[];
  media: MediaCard[];
  news: News[];
  counts: Record<string, number>;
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
  tradition: string | null;
  strings: number | null;
  frets: number | null;
  parts: InstrumentPart[];
  images: string[];
}
