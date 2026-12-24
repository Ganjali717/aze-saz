import { PagePicture } from '../components/ui/Picture';
import { useParams } from 'react-router-dom';
import { paths } from '../app/paths';
import { Marks, RightsBadge, StatusBadge } from '../components/ui/Badges';
import { ErrorBlock } from '../components/ui/ErrorBlock';
import { NotFoundBlock } from '../components/ui/NotFoundBlock';
import { PageHead } from '../components/ui/PageHead';
import { SideCard } from '../components/ui/Part';
import { useInstrument } from '../features/instruments/api';
import { useI18n } from '../i18n/context';
import { describe } from '../lib/head';
import { isNotFound } from '../lib/apiErrors';
import '../features/catalog/catalog.css';

export function InstrumentPage() {
  const { t } = useI18n();
  const { slug = '' } = useParams();
  const q = useInstrument(slug);
  if (q.isPending) return <div className="page profile-skeleton skeleton" aria-busy="true" />;
  if (q.isError) return isNotFound(q.error) ? <NotFoundBlock /> : <ErrorBlock onRetry={() => void q.refetch()} />;
  const ins = q.data;
  const unknown = t('profile.yearsUnknown');
  return (
    <div className="page">
      <PageHead
        crumbs={[{ label: t('nav.ashiqs'), to: paths.ashiqs() }, { label: t('nav.ashiqs.instruments'), to: paths.instruments() }, { label: ins.name }]}
        eyebrow={t('nav.ashiqs.instruments')}
        title={ins.name}
        head={{ description: describe(t('nav.ashiqs.instruments'), ins.altNames.join(', '), ins.tradition) }}
      >
        <div className="phead-badges">
          <StatusBadge status={ins.sourceStatus} />
          <RightsBadge rights={ins.rights} />
          <Marks of={ins} />
        </div>
      </PageHead>
      <div className="wrap profile-body prof">
        <div className="prof-main">
              <PagePicture of={ins.image} />
          <h2>{t('instruments.parts')}</h2>
          {ins.parts.length === 0 ? (
            <p className="muted">{t('profile.emptyTab')}</p>
          ) : (
            <ol className="parts-list">
              {ins.parts.map((p) => (
                <li key={p.key}>
                  <h3>{p.name}</h3>
                  <p>{p.description ?? t('home.saz.noDescription')}</p>
                </li>
              ))}
            </ol>
          )}
        </div>
        <aside className="prof-side" aria-label={t('profile.facts')}>
          <SideCard title={ins.name}>
          <dl className="kv">
            <dt>{t('instruments.tradition')}</dt>
            <dd>{ins.tradition ?? unknown}</dd>
            <dt>{t('instruments.stringsTitle')}</dt>
            <dd>{ins.strings ?? unknown}</dd>
            <dt>{t('instruments.fretsTitle')}</dt>
            <dd>{ins.frets ?? unknown}</dd>
            <dt>{t('profile.altNames')}</dt>
            <dd>{ins.altNames.length ? ins.altNames.join(', ') : '—'}</dd>
          </dl>
          </SideCard>
        </aside>
      </div>
    </div>
  );
}
