import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { cms } from '../api';
import { siteKeys, sitePath, type SiteDoc } from './useSiteDoc';
import { themeVars, type Theme, type ThemeRules } from './themeModel';

export const rulesQuery = { queryKey: ['cms', 'site-theme'], queryFn: () => cms<ThemeRules>('GET', '/cms/site-theme'), staleTime: Infinity } as const;

/** The published theme as custom properties, for previews. */
export function useLiveTheme(): Record<string, string> | undefined {
  const rules = useQuery(rulesQuery).data;
  const live = useQuery({ queryKey: [...siteKeys.doc('theme'), 'live'], queryFn: () => cms<{ doc: SiteDoc }>('GET', sitePath('theme')) }).data?.doc.live as Theme | null | undefined;
  return useMemo(() => (rules && live ? themeVars(live, rules) : undefined), [rules, live]);
}
