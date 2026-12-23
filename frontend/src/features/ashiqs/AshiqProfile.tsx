import { Picture, PictureCredit } from '../../components/ui/Picture';
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import type { AshiqDetail } from '../../api/types';
import { paths } from '../../app/paths';
import { Marks, RightsBadge, StatusBadge } from '../../components/ui/Badges';
import { LinkedAshiqs } from '../../components/ui/LinkedAshiqs';
import { PageHead } from '../../components/ui/PageHead';
import { Tabs, type TabDef } from '../../components/ui/Tabs';
import { useI18n } from '../../i18n/context';
import { absoluteUrl, describe } from '../../lib/head';
import { useLabels } from '../../lib/labels';
import { useTabParam } from '../../lib/useTabParam';
import { AshiqTabContent, type AshiqTab } from './AshiqTabs';

const TAB_IDS: AshiqTab[] = ['bio', 'havalar', 'seirler', 'media', 'nesrler', 'menbeler'];

function years(a: AshiqDetail, unknown: string): string {
  if (a.birthYear === null && a.deathYear === null) return unknown;
  return `${a.birthYear ?? '?'} – ${a.deathYear ?? '?'}`;
}

// Ashiq profile: tabs in the main column, facts and relations in a column
// that is sticky on desktop (EM, M2 notes).
export function AshiqProfile({ ashiq }: { ashiq: AshiqDetail }) {
  const { t } = useI18n();
  const { option, taxonomy } = useLabels();
  const [tab, selectTab] = useTabParam(TAB_IDS);
  const c = ashiq.counts;
  // schema.org Person with known facts only (no invented dates or places).
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: ashiq.displayName,
    ...(ashiq.altNames.length > 0 && { alternateName: ashiq.altNames }),
    ...(ashiq.birthYear !== null && { birthDate: String(ashiq.birthYear) }),
    ...(ashiq.deathYear !== null && { deathDate: String(ashiq.deathYear) }),
    ...(ashiq.places[0] && { homeLocation: { '@type': 'Place', name: ashiq.places.map((p) => p.name).join(', ') } }),
    ...(ashiq.bio && { description: ashiq.bio }),
    jobTitle: option('ashiqRoles', ashiq.role),
    url: absoluteUrl(paths.ashiq(ashiq.slug)),
  };
  const tabs: TabDef[] = [
    { id: 'bio', label: t('profile.tab.bio') },
    { id: 'havalar', label: t('nav.havas'), count: c.havas },
    { id: 'seirler', label: t('nav.poems'), count: c.poems },
    { id: 'media', label: t('profile.tab.media'), count: c.media },
    { id: 'nesrler', label: t('profile.tab.publications'), count: c.publications },
    { id: 'menbeler', label: t('profile.tab.sources'), count: c.sources },
  ];

  return (
    <article className="profile">
      <PageHead crumbs={[{ label: t('nav.ashiqs'), to: paths.ashiqs() }, { label: ashiq.displayName }]} eyebrow={option('ashiqRoles', ashiq.role)}
        title={ashiq.displayName}
        head={{
          type: 'profile',
          description: describe(option('ashiqRoles', ashiq.role), ashiq.period, ashiq.places.map((p) => p.name).join(', '), t('seo.ashiqSuffix')),
          jsonLd,
        }}
      >
        <div className="phead-badges">
          <StatusBadge status={ashiq.sourceStatus} />
          <RightsBadge rights={ashiq.rights} />
          <Marks of={ashiq} />
        </div>
        {ashiq.altNames.length > 0 && (
          <p className="phead-lead">
            {t('profile.altNames')}: {ashiq.altNames.join(', ')}
          </p>
        )}
      </PageHead>
      <div className="wrap prof">
        <div className="prof-main">
          <Tabs
            tabs={tabs}
            selected={tab}
            label={t('profile.tabsLabel')}
            onSelect={selectTab}
          >
            <AshiqTabContent tab={tab} ashiq={ashiq} />
          </Tabs>
        </div>
        <aside className="prof-side" aria-label={t('profile.facts')}>
          {ashiq.image ? (
            <figure>
              <Picture of={ashiq.image} sizes="(max-width: 860px) 100vw, 320px" className="portrait-frame" eager />
              <PictureCredit of={ashiq.image} />
            </figure>
          ) : (
            <div className="portrait art-teal pattern" aria-hidden="true">
              <span className="glyph">{ashiq.glyph}</span>
            </div>
          )}
          <dl className="kv">
            <dt>{t('ashiqs.role')}</dt>
            <dd>{option('ashiqRoles', ashiq.role)}</dd>
            <dt>{t('ashiqs.period')}</dt>
            <dd>{ashiq.period ?? t('meta.periodUnknown')}</dd>
            <dt>{t('profile.years')}</dt>
            <dd>{years(ashiq, t('profile.yearsUnknown'))}</dd>
            <dt>{t('ashiqs.place')}</dt>
            <dd>
              {ashiq.places.length === 0
                ? t('meta.placeUnknown')
                : ashiq.places.map((p, i) => (
                    <Fragment key={p.slug}>
                      {i > 0 && ', '}
                      <Link to={paths.place(p.slug)}>{p.name}</Link>
                    </Fragment>
                  ))}
            </dd>
            <dt>{t('ashiqs.genre')}</dt>
            <dd>{ashiq.genres.length ? ashiq.genres.map((g) => taxonomy('poem_genre', g)).join(', ') : '—'}</dd>
            <dt>{t('nav.ashiqs.instruments')}</dt>
            <dd>
              {ashiq.instruments.length === 0
                ? '—'
                : ashiq.instruments.map((ins, i) => (
                    <Fragment key={ins.slug}>
                      {i > 0 && ', '}
                      <Link to={paths.instrument(ins.slug)}>{ins.title}</Link>
                    </Fragment>
                  ))}
            </dd>
          </dl>
          <div className="side-block">
            <h2>{t('profile.teachers')}</h2>
            <LinkedAshiqs items={ashiq.teachers} empty={t('profile.noData')} />
          </div>
          <div className="side-block">
            <h2>{t('profile.students')}</h2>
            <LinkedAshiqs items={ashiq.students} empty={t('profile.noData')} />
          </div>
          {ashiq.family.length > 0 && (
            <div className="side-block">
              <h2>{t('profile.family')}</h2>
              <LinkedAshiqs items={ashiq.family} empty={t('profile.noData')} />
            </div>
          )}
          <Link className="link" to={paths.lineage()}>
            {t('nav.ashiqs.lineage')} →
          </Link>
        </aside>
      </div>
    </article>
  );
}
