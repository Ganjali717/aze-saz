import { queryOptions, useQuery } from '@tanstack/react-query';
import { apiGet } from './client';

// GET /site (docs/api/openapi.yaml): settings editors change in the CMS.
export interface SiteContacts {
  email: string | null;
  phone: string | null;
  address: string | null;
}

export interface SiteSocial {
  network: string;
  url: string;
}

export interface SiteBanner {
  active: boolean;
  text: string;
  link: string | null;
  level: 'info' | 'warning';
  until: string | null;
}

/** Steps: semitones from the first course to each of the three. */
export interface SazTuning {
  name: string;
  steps: [number, number, number];
  confirmed: boolean;
}
export interface SazSettings {
  /** MIDI number of the open first course. */
  base: number;
  tunings: SazTuning[];
}

export interface Site {
  saz?: SazSettings;
  /** Short texts of the frame; null: the built-in ones. */
  general?: { topline: string | null; slogan: string | null };
  contacts: SiteContacts;
  socials: SiteSocial[];
  banner: SiteBanner | null;
  maintenance: { on: boolean; message: string | null };
  extra: Record<string, unknown>;
  /** Pages made in the builder; one of the owner's own has its title. */
  pages?: Record<string, { az: string; en?: string; ru?: string } | null>;
}

export const siteQuery = () =>
  queryOptions({ queryKey: ['site'], queryFn: ({ signal }) => apiGet<Site>('/site', signal), staleTime: 60_000 });

// The site settings; undefined while loading or when the API has none
// (callers then keep the built-in texts).
export function useSite(): Site | undefined {
  return useQuery(siteQuery()).data;
}
