import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useI18n } from '../i18n/context';
import { queries } from './queries';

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
  placeLevels: Option[];
  searchCategories: Option[];
  taxonomies: Partial<Record<TaxonomyName, Taxonomy[]>>;
  alphabet: string[];
  periods: string[];
  havaGroups: string[];
}

// Reference data changes only on deploy or editorial edits, so it is cached
// for the whole session and shared by the header, filters and cards.
// The API has Azerbaijani labels; those of the other languages are put over
// them here, once for everybody. What an editor wrote in the CMS wins.
export function useMeta() {
  const { lang, nameOf } = useI18n();
  const select = useCallback(
    (m: Meta): Meta => {
      if (lang === 'az') return m;
      const named = (list: string, options: Option[]) => options.map((o) => ({ ...o, label: nameOf(list, o.value) ?? o.label }));
      return {
        ...m,
        sourceStatuses: named('sourceStatuses', m.sourceStatuses),
        rights: named('rights', m.rights),
        ashiqRoles: named('ashiqRoles', m.ashiqRoles),
        havaFeatures: named('havaFeatures', m.havaFeatures),
        mediaKinds: named('mediaKinds', m.mediaKinds),
        placeLevels: named('placeLevels', m.placeLevels),
        searchCategories: named('searchCategories', m.searchCategories),
        taxonomies: Object.fromEntries(
          Object.entries(m.taxonomies).map(([list, terms]) => [list, terms.map((x) => ({ ...x, label: { ...x.label, [lang]: x.label[lang] ?? nameOf(list, x.slug) ?? null } }))]),
        ),
      };
    },
    [lang, nameOf],
  );
  return useQuery({ ...queries.meta(), select });
}
