import { useParams } from 'react-router-dom';
import type { InstrumentDetail } from '../api/types';
import { paths } from '../app/paths';
import { RichText } from '../components/rich/RichText';
import { Marks, RightsBadge, StatusBadge } from '../components/ui/Badges';
import { ErrorBlock } from '../components/ui/ErrorBlock';
import { NotFoundBlock } from '../components/ui/NotFoundBlock';
import { PageHead } from '../components/ui/PageHead';
import { Part } from '../components/ui/Part';
import { PagePicture } from '../components/ui/Picture';
import { toneAt } from '../components/ui/tone';
import { AshiqCard } from '../features/ashiqs/AshiqCard';
import { Sources } from '../features/ashiqs/AshiqParts';
import { HavaCard } from '../features/havas/HavaCard';
import { SazAnatomy } from '../features/home/SazAnatomy';
import { useInstrument } from '../features/instruments/api';
import { InstrumentAnatomy } from '../features/instruments/InstrumentAnatomy';
import { isDrawn } from '../features/instruments/layouts';
import { hasModel } from '../features/instruments/models';
import { InstrumentFacts } from '../features/instruments/InstrumentFacts';
import { MediaCard } from '../features/media/MediaCard';
import { useI18n } from '../i18n/context';
import { isNotFound } from '../lib/apiErrors';
import { describe } from '../lib/head';
import '../features/catalog/catalog.css';
import '../features/home/home.css';

export function InstrumentPage() {
  const { t } = useI18n();
  const { slug = '' } = useParams();
  const q = useInstrument(slug);
  if (q.isPending) return <div className="page profile-skeleton skeleton" aria-busy="true" />;
  if (q.isError) return isNotFound(q.error) ? <NotFoundBlock /> : <ErrorBlock onRetry={() => void q.refetch()} />;
  const ins = q.data;
  return (
    <div className="page">
      <PageHead
        crumbs={[{ label: t('nav.ashiqs'), to: paths.ashiqs() }, { label: t('nav.ashiqs.instruments'), to: paths.instruments() }, { label: ins.name }]}
        eyebrow={t('nav.ashiqs.instruments')}
        title={ins.name}
        head={{ description: ins.summary ?? describe(t('nav.ashiqs.instruments'), ins.altNames.join(', '), ins.tradition) }}
      >
        {ins.summary && <p className="phead-lead">{ins.summary}</p>}
        <div className="phead-badges">
          <StatusBadge status={ins.sourceStatus} />
          <RightsBadge rights={ins.rights} />
          <Marks of={ins} />
        </div>
      </PageHead>
      {/* Its parts on the picture, or in 3D. */}
      {hasModel(ins.slug) && (
        <div className="saz-top">
          {isDrawn(ins.slug) ? <InstrumentAnatomy slug={ins.slug} /> : <SazAnatomy model />}
        </div>
      )}
      <InstrumentFacts of={ins} />
      <div className="wrap profile-body thing-parts">
        <PagePicture of={ins.image} />
        <About of={ins} />
      </div>
    </div>
  );
}

/** What there is of it, part after part; a part without anything is left out. */
function About({ of: ins }: { of: InstrumentDetail }) {
  const { t } = useI18n();
  return (
    <>
      {ins.description && <Part id="tesvir" title={t('instruments.description')}><RichText of={ins} field="description" plain={ins.description} /></Part>}
      {!hasModel(ins.slug) && ins.parts.length > 0 && (
        <Part id="hisseler" title={t('instruments.parts')}>
          <ol className="parts-list">
            {ins.parts.map((p) => (
              <li key={p.key}>
                <h3>{p.name}</h3>
                <p>{p.description ?? t('home.saz.noDescription')}</p>
              </li>
            ))}
          </ol>
        </Part>
      )}
      {ins.history && <Part id="tarix" title={t('instruments.history')}><div className="prose">{ins.history}</div></Part>}
      {ins.media.length > 0 && <Part id="media" title={t('instruments.media')}><div className="grid g3">{ins.media.map((m, i) => <MediaCard key={m.id} media={m} tone={toneAt(i)} />)}</div></Part>}
      {ins.havas.length > 0 && <Part id="havalar" title={t('instruments.havas')}><div className="grid g3">{ins.havas.map((h, i) => <HavaCard key={h.id} hava={h} tone={toneAt(i)} />)}</div></Part>}
      {ins.ashiqs.length > 0 && <Part id="asiqlar" title={t('instruments.ashiqs')}><div className="people">{ins.ashiqs.map((a, i) => <AshiqCard key={a.id} ashiq={a} tone={toneAt(i)} />)}</div></Part>}
      {ins.sources.length > 0 && <Part id="menbeler" title={t('instruments.sources')}><Sources items={ins.sources} /></Part>}
    </>
  );
}
