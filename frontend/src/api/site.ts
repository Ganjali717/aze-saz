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

export interface Site {
  contacts: SiteContacts;
  socials: SiteSocial[];
  banner: SiteBanner | null;
  maintenance: { on: boolean; message: string | null };
  extra: Record<string, unknown>;
}

export const siteQuery = () =>
  queryOptions({ queryKey: ['site'], queryFn: ({ signal }) => apiGet<Site>('/site', signal), staleTime: 60_000 });

// The site settings; undefined while loading or when the API has none
// (callers then keep the built-in texts).
export function useSite(): Site | undefined {
  return useQuery(siteQuery()).data;
}
