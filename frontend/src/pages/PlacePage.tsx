import { PagePicture } from '../components/ui/Picture';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { queries } from '../api/queries';
import { paths } from '../app/paths';
import { Marks, StatusBadge } from '../components/ui/Badges';
import { DetailState } from '../components/ui/DetailState';
import { CardGrid } from '../components/ui/CardGrid';
import { commas } from '../components/ui/commas';
import { FactsCard } from '../components/ui/Facts';
import { toneAt } from '../components/ui/tone';
import { AshiqCard } from '../features/ashiqs/AshiqCard';
import { PageHead } from '../components/ui/PageHead';
import { Part } from '../components/ui/Part';
import { SourcesInline } from '../components/ui/SourcesInline';
import { GoyceMap } from '../features/goyce/GoyceMap';
import { isPlaced } from '../features/goyce/onMap';
import { useI18n } from '../i18n/context';
import { describe } from '../lib/head';
import { useLabels } from '../lib/labels';
import '../features/catalog/catalog.css';

// WGS84 coordinates as text, beside the map.
function coords(lat: number, lon: number): string {
  return `${lat.toFixed(5)}° ${lat >= 0 ? 'N' : 'S'}, ${lon.toFixed(5)}° ${lon >= 0 ? 'E' : 'W'}`;
}

export function PlacePage() {
  const { t } = useI18n();
  const { option } = useLabels();
  const { slug = '' } = useParams();
  const q = useQuery(queries.place(slug));
  return (
    <DetailState query={q}>
      {(p) => (
        <article>
          <PageHead
            crumbs={[
              { label: t('nav.goyce'), to: paths.goyce() },
              { label: t('nav.goyce.rayonlar'), to: paths.goyceSection('rayonlar') },
              ...p.chain
                .slice(1)
                .reverse()
                // The mahal is the section itself: «Göyçə» once (QA #245).
                .filter((c) => c.name !== t('nav.goyce') && c.name !== 'Göyçə')
                .map((c) => ({ label: c.name, to: paths.place(c.slug) })),
              { label: p.name },
            ]}
            eyebrow={option('placeLevels', p.level)}
            title={p.name}
            head={{ description: describe(option('placeLevels', p.level), p.chain.slice(1).map((c) => c.name).join(', '), t('seo.ashiqSuffix')) }}
          >
            <div className="phead-badges">
              <StatusBadge status={p.sourceStatus} />
              <Marks of={p} />
            </div>
          </PageHead>
          <div className="wrap profile-body prof">
            <div className="prof-main">
              <PagePicture of={p.image} />
              <Part id="asiqlar" title={t('place.ashiqs')} more={p.ashiqs.length > 0 ? { to: paths.ashiqs({ place: p.slug }), label: t('place.filterList') } : undefined}>
                {p.ashiqs.length === 0 ? (
                  <p className="muted">{t('place.noAshiqs')}</p>
                ) : (
                  <CardGrid>
                    {p.ashiqs.map((a, n) => <AshiqCard key={a.id} ashiq={a} tone={toneAt(n)} />)}
                  </CardGrid>
                )}
              </Part>
              {isPlaced(p) && (
                <Part id="xerite" title={t('map.name')}>
                  <GoyceMap focus={p.slug} />
                </Part>
              )}
              {p.children.length > 0 && (
                <Part id="yerler" title={t('place.children')}>
                  <ul className="rows">
                    {p.children.map((c) => (
                      <li key={c.slug}>
                        <Link to={paths.place(c.slug)}>{c.name}</Link>
                        <span className="muted">{option('placeLevels', c.level)}</span>
                      </li>
                    ))}
                  </ul>
                </Part>
              )}
              {p.sources.length > 0 && (
                <Part id="menbeler" title={t('profile.tab.sources')}>
                  <SourcesInline items={p.sources} />
                </Part>
              )}
            </div>
            <aside className="prof-side" aria-label={t('profile.facts')}>
              <FactsCard
                title={option('placeLevels', p.level)}
                facts={[
                  [t('place.names'), [p.historicalName, p.modernName !== p.historicalName && p.modernName].filter(Boolean).join(' / ')],
                  [t('place.altNames'), p.altNames.join(', ')],
                  [t('place.coords'), p.lat !== null && p.lon !== null ? coords(p.lat, p.lon) : null],
                  [t('place.partOf'), commas(p.chain.slice(1).map((c) => ({ key: c.slug, node: <Link to={paths.place(c.slug)}>{c.name}</Link> })))],
                ]}
              />
            </aside>
          </div>
        </article>
      )}
    </DetailState>
  );
}
