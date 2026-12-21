import { useQuery } from '@tanstack/react-query';
import { apiGet } from './client';

// Subset of the Meta schema (docs/api/openapi.yaml) the UI uses.
export interface Option {
  value: string;
  label: string;
}

export interface LocalizedText {
  az: string;
  en: string | null;
  ru: string | null;
}

export interface Taxonomy {
  slug: string;
  label: LocalizedText;
}

export type TaxonomyName =
  | 'poem_genre'
  | 'pub_type'
  | 'media_type'
  | 'archive_type'
  | 'lesson_category'
  | 'news_category';

export interface Meta {
  sourceStatuses: Option[];
  rights: Option[];
  ashiqRoles: Option[];
  havaFeatures: Option[];
  mediaKinds: Option[];
  searchCategories: Option[];
  taxonomies: Partial<Record<TaxonomyName, Taxonomy[]>>;
  alphabet: string[];
  periods: string[];
  havaGroups: string[];
}

// Reference data changes only on deploy or editorial edits, so it is cached
// for the whole session and shared by the header, filters and cards.
export function useMeta() {
  return useQuery({
    queryKey: ['meta'],
    queryFn: ({ signal }) => apiGet<Meta>('/meta', signal),
    staleTime: Infinity,
  });
}
