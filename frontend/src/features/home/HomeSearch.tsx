import { Link } from 'react-router-dom';
import { useMeta } from '../../api/meta';
import type { HavaCard } from '../../api/types';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { HeaderSearch } from '../search/HeaderSearch';

// Quick-search chips come from real data (hava of the week, reference
// labels from /meta), never from invented names.
function quickTerms(havaOfWeek: HavaCard | null | undefined, meta: ReturnType<typeof useMeta>['data']): string[] {
  const label = (list: { value: string; label: string }[] | undefined, v: string) => list?.find((o) => o.value === v)?.label;
  const tax = (name: 'poem_genre' | 'pub_type' | 'media_type', slug: string) =>
    meta?.taxonomies[name]?.find((x) => x.slug === slug)?.label.az;
  return [
    havaOfWeek?.name,
    tax('poem_genre', 'qosma'),
    label(meta?.ashiqRoles, 'ustad'),
    tax('media_type', 'musahibe'),
    tax('pub_type', 'monoqrafiya'),
  ].filter((x): x is string => Boolean(x));
}

export function HomeSearch({ havaOfWeek }: { havaOfWeek: HavaCard | null | undefined }) {
  const { t } = useI18n();
  const meta = useMeta();
  const terms = quickTerms(havaOfWeek, meta.data);
  return (
    <div className="wrap gsearch">
      <HeaderSearch big idPrefix="home" />
      <div className="gsearch-quick">
        <span>{t('home.search.quick')}:</span>
        {terms.map((q) => (
          <Link key={q} to={paths.search({ q })}>
            {q}
          </Link>
        ))}
        <span className="gsearch-note">{t('home.search.note')}</span>
      </div>
    </div>
  );
}
