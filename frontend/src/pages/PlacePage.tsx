import { PagePicture } from '../components/ui/Picture';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { queries } from '../api/queries';
import { paths } from '../app/paths';
import { Marks, StatusBadge } from '../components/ui/Badges';
import { DetailState } from '../components/ui/DetailState';
import { PageHead } from '../components/ui/PageHead';
import { SourcesInline } from '../components/ui/SourcesInline';
import { useI18n } from '../i18n/context';
import { describe } from '../lib/head';
import { useLabels } from '../lib/labels';
import '../features/catalog/catalog.css';

// WGS84 coordinates as text until the interactive map opens (TZ v2 §3.B.5).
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
                .map((c) => ({ label: c.name, to: paths.place(c.slug) })),
              { label: p.name },
            ]}
            eyebrow={t('place.selected')}
            title={p.name}
            head={{ description: describe(option('placeLevels', p.level), p.chain.slice(1).map((c) => c.name).join(', '), t('seo.ashiqSuffix')) }}
          >
            <div className="phead-badges">
              <StatusBadge status={p.sourceStatus} />
              <Marks of={p} />
            </div>
          </PageHead>
          <div className="wrap prof">
            <div className="prof-main">
              <PagePicture of={p.image} />
              <h2>{t('place.ashiqs')}</h2>
              {p.ashiqs.length === 0 ? (
                <p className="muted">{t('place.noAshiqs')}</p>
              ) : (
                <ul className="rows">
                  {p.ashiqs.map((a) => (
                    <li key={a.slug}>
                      <Link to={paths.ashiq(a.slug)}>{a.displayName}</Link>
                      <StatusBadge status={a.sourceStatus} />
                    </li>
                  ))}
                </ul>
              )}
              {p.ashiqs.length > 0 && (
                <Link className="link list-more" to={paths.ashiqs({ place: p.slug })}>
                  {t('place.filterList')}
                </Link>
              )}
              {p.children.length > 0 && (
                <>
                  <h2 className="h-gap">{t('place.children')}</h2>
                  <ul className="rows">
                    {p.children.map((c) => (
                      <li key={c.slug}>
                        <Link to={paths.place(c.slug)}>{c.name}</Link>
                        <span className="muted">{option('placeLevels', c.level)}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <h2 className="h-gap">{t('profile.tab.sources')}</h2>
              <SourcesInline items={p.sources} />
            </div>
            <aside className="prof-side" aria-label={t('profile.facts')}>
              <dl className="kv">
                <dt>{t('place.level')}</dt>
                <dd>{option('placeLevels', p.level)}</dd>
                <dt>{t('place.names')}</dt>
                <dd>
                  {p.historicalName ?? t('profile.yearsUnknown')} / {p.modernName ?? t('profile.yearsUnknown')}
                </dd>
                {p.altNames.length > 0 && (
                  <>
                    <dt>{t('place.altNames')}</dt>
                    <dd>{p.altNames.join(', ')}</dd>
                  </>
                )}
                <dt>{t('place.coords')}</dt>
                <dd>{p.lat !== null && p.lon !== null ? coords(p.lat, p.lon) : t('profile.yearsUnknown')}</dd>
                <dt>{t('place.partOf')}</dt>
                <dd>
                  {p.chain.length > 1
                    ? p.chain.slice(1).map((c, i) => (
                        <span key={c.slug}>
                          {i > 0 && ', '}
                          <Link to={paths.place(c.slug)}>{c.name}</Link>
                        </span>
                      ))
                    : '—'}
                </dd>
              </dl>
              <div className="map-soon map-soon--small" role="status">
                <span className="soon">{t('nav.soon')}</span> {t('nav.goyce.xerite')}
              </div>
            </aside>
          </div>
        </article>
      )}
    </DetailState>
  );
}
