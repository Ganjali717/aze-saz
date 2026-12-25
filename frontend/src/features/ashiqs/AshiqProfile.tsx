import { Medallion } from '../../components/ui/Medallion';
import { commas } from '../../components/ui/commas';
import { FactsCard } from '../../components/ui/Facts';
import { Part, SideCard } from '../../components/ui/Part';
import { PictureCredit } from '../../components/ui/Picture';
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import type { AshiqDetail, Poem } from '../../api/types';
import { paths } from '../../app/paths';
import { Marks, RightsBadge, StatusBadge } from '../../components/ui/Badges';
import { LinkedAshiqs } from '../../components/ui/LinkedAshiqs';
import { PageHead } from '../../components/ui/PageHead';
import { inLang } from '../../i18n/address';
import { useI18n } from '../../i18n/context';
import { absoluteUrl, describe } from '../../lib/head';
import { useLabels } from '../../lib/labels';
import { useOldTab } from '../../lib/useOldTab';
import { useSubList } from '../catalog/api';
import { firstLines } from '../poems/firstLine';
import { AshiqParts } from './AshiqParts';
import { timeline } from './timeline';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight } from '../../components/ui/icons';
import { useTerm } from '../../lib/terms';

/** «1821–1926», «1821–?»; nothing when neither is known. */
const lifeYears = (a: AshiqDetail) => (a.birthYear === null && a.deathYear === null ? '' : `${String(a.birthYear ?? '?')}–${a.deathYear === null ? '' : String(a.deathYear)}`);

// The page of an ashiq (mockup S02): portrait and a quote over the head, the
// line of life, then the parts, and the facts in the right column.
export function AshiqProfile({ ashiq }: { ashiq: AshiqDetail }) {
  const term = useTerm();
  const { t, tn, lang } = useI18n();
  const { option, taxonomy } = useLabels();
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
    url: absoluteUrl(inLang(lang, paths.ashiq(ashiq.slug))),
  };
  const poems = useSubList<Poem>(`/ashiqs/${encodeURIComponent(ashiq.slug)}/poems`, c.poems > 0);
  const quoted = poems.data?.items.find((p) => p.rights === 'open' && firstLines(p).length === 2);
  const steps = timeline(ashiq);
  useOldTab(true);

  return (
    <article className="profile">
      <PageHead crumbs={[{ label: t('nav.ashiqs'), to: paths.ashiqs() }, { label: ashiq.displayName }]} eyebrow={[option('ashiqRoles', ashiq.role), term(ashiq.period)].filter(Boolean).join(' · ')}
        title={ashiq.displayName}
        head={{
          type: 'profile',
          description: describe(option('ashiqRoles', ashiq.role), term(ashiq.period), ashiq.places.map((p) => p.name).join(', '), t('seo.ashiqSuffix')),
          jsonLd,
        }}
      >
        <div className="phead-badges">
          <StatusBadge status={ashiq.sourceStatus} />
          <RightsBadge rights={ashiq.rights} />
          <Marks of={ashiq} />
        </div>
        <p className="phead-lead">{[lifeYears(ashiq), ashiq.places.map((p) => p.name).join(', ')].filter(Boolean).join(' · ')}</p>
        {(c.poems > 0 || c.havas > 0) && (
          <div className="phead-actions">
            {c.poems > 0 && (
              <a className="btn" href="#seirler">
                {tn(c.poems, 'profile.readPoems')}
              </a>
            )}
            {c.havas > 0 && (
              <a className="btn ghost" href="#havalar">
                {t('profile.hearHavas')}
              </a>
            )}
          </div>
        )}
      </PageHead>
      <div className="wrap profile-body">
        <div className="profile-top">
          <figure>
            <Medallion image={ashiq.image} letter={ashiq.glyph} tone="gold" sizes="(max-width: 860px) 60vw, 280px" eager />
            {ashiq.image && <PictureCredit of={ashiq.image} />}
          </figure>
          {quoted && (
            <blockquote>
              <i className="buta" aria-hidden="true" />
              <p>
                «{firstLines(quoted)[0]}
                <br />
                {firstLines(quoted)[1]}»
              </p>
              <footer>
                — {ashiq.displayName}, <Link to={paths.poem(quoted.slug)}>«{quoted.title}»</Link>
              </footer>
            </blockquote>
          )}
        </div>
        {steps.length > 0 && (
          <Part id="heyat" title={t('profile.life')}>
            <ol className="life">
              {steps.map((s) => (
                <li key={s.kind}>
                  <i className="buta" aria-hidden="true" />
                  {/* No year known: no dash that looks like a mistake (QA #245). */}
                  {s.year !== null && <b>{s.year}</b>}
                  <span>
                    {t(`profile.life.${s.kind}`)}
                    {s.names.map((n, i) => (
                      <Fragment key={n.slug}>
                        {i === 0 ? ' ' : ', '}
                        <Link to={paths.ashiq(n.slug)}>{n.name}</Link>
                      </Fragment>
                    ))}
                  </span>
                </li>
              ))}
            </ol>
          </Part>
        )}
        <div className="prof">
        <div className="prof-main">
          <AshiqParts ashiq={ashiq} />
        </div>
        <aside className="prof-side" aria-label={t('profile.facts')}>
          <FactsCard
            title={t('hava.tab.passport')}
            facts={[
              [t('ashiqs.role'), option('ashiqRoles', ashiq.role)],
              [t('ashiqs.period'), term(ashiq.period)],
              [t('profile.years'), lifeYears(ashiq)],
              [t('ashiqs.place'), commas(ashiq.places.map((p) => ({ key: p.slug, node: <Link to={paths.place(p.slug)}>{p.name}</Link> })))],
              [t('profile.altNames'), ashiq.altNames.join(', ')],
              [t('ashiqs.genre'), ashiq.genres.map((g) => taxonomy('poem_genre', g)).join(', ')],
              [t('nav.ashiqs.instruments'), commas(ashiq.instruments.map((ins) => ({ key: ins.slug, node: <Link to={paths.instrument(ins.slug)}>{ins.title}</Link> })))],
            ]}
          />
          {ashiq.teachers.length > 0 && (
            <SideCard title={t('profile.teachers')}>
              <LinkedAshiqs items={ashiq.teachers} empty={t('profile.noData')} />
            </SideCard>
          )}
          {ashiq.students.length > 0 && (
            <SideCard title={t('profile.students')}>
              <LinkedAshiqs items={ashiq.students} empty={t('profile.noData')} />
              <Link className="link" to={paths.lineage()}>
                {t('nav.ashiqs.lineage')}<Icon of={ArrowRight} size={16} side="after" />
              </Link>
            </SideCard>
          )}
          {ashiq.family.length > 0 && (
            <SideCard title={t('profile.family')}>
              <LinkedAshiqs items={ashiq.family} empty={t('profile.noData')} />
            </SideCard>
          )}
          <p className="side-note">
            {t('profile.mistake')} <Link to={paths.about('elaqe')}>{t('profile.write')}</Link>
          </p>
        </aside>
        </div>
      </div>
    </article>
  );
}
