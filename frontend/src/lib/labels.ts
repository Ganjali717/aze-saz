import { useCallback } from 'react';
import { useMeta, type Option, type TaxonomyName } from '../api/meta';
import { useI18n } from '../i18n/context';

type EnumName = 'sourceStatuses' | 'rights' | 'ashiqRoles' | 'havaFeatures' | 'mediaKinds' | 'placeLevels';

// Display labels for API enum values and taxonomy slugs, from /meta.
// Falls back to the raw value while /meta loads, so nothing is invented.
export function useLabels() {
  const { data } = useMeta();
  const { lang } = useI18n();

  const option = useCallback(
    (name: EnumName, value: string) => data?.[name].find((o: Option) => o.value === value)?.label ?? value,
    [data],
  );
  const taxonomy = useCallback(
    (name: TaxonomyName, slug: string) => {
      const t = data?.taxonomies[name]?.find((x) => x.slug === slug);
      return t ? (t.label[lang] ?? t.label.az) : slug;
    },
    [data, lang],
  );
  return { option, taxonomy };
}
