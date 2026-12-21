import { useQuery } from '@tanstack/react-query';
import { queries } from '../../api/queries';
import { SampleBadge } from '../../components/ui/Badges';
import { ErrorBlock } from '../../components/ui/ErrorBlock';
import { useI18n } from '../../i18n/context';
import { isNotFound } from '../../lib/apiErrors';

// Body of an editorial text page (Göyçə, Haqqında). The heading comes from
// the page's own record; empty text says it is being prepared.
export function TextPage({ slug }: { slug: string }) {
  const { t } = useI18n();
  const q = useQuery(queries.page(slug));
  if (q.isPending) return <div className="sub-skeleton skeleton" aria-busy="true" />;
  if (q.isError) return isNotFound(q.error) ? <p className="muted">{t('page.textPending')}</p> : <ErrorBlock onRetry={() => void q.refetch()} />;
  const p = q.data;
  return (
    <div className="text-page">
      <h2>
        {p.title} {p.isSample && <SampleBadge />}
      </h2>
      {p.lead && <p className="lead-text">{p.lead}</p>}
      {p.body ? <div className="prose">{p.body}</div> : !p.lead && <p className="muted">{t('page.textPending')}</p>}
    </div>
  );
}
