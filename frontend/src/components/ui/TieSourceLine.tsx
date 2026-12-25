import type { TieSource } from '../../api/types';
import { useI18n } from '../../i18n/context';

/** «Mənbə: …» under a tie between an ashiq and a tune. */
export function TieSourceLine({ of: { source, page } }: { of: TieSource }) {
  const { t } = useI18n();
  if (!source) return null;
  return (
    <small className="tie-source">
      {t('lineage.source')}: {source.url && /^https?:/.test(source.url) ? <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a> : source.title}
      {[source.citation, page].filter(Boolean).map((x) => `, ${String(x)}`)}
    </small>
  );
}
