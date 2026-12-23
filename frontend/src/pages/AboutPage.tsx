import { Link, useParams } from 'react-router-dom';
import { aboutPages, paths, type AboutPage as AboutPageId } from '../app/paths';
import { NotFoundBlock } from '../components/ui/NotFoundBlock';
import { PageHead } from '../components/ui/PageHead';
import { aboutPageSlug } from '../features/about/pages';
import { TextPage } from '../features/about/TextPage';
import { StatusBadge } from '../components/ui/Badges';
import { brand } from '../config/brand';
import { useI18n } from '../i18n/context';
import { ContactForm, SubmitMaterialForm } from '../features/forms/PublicForms';
import '../features/catalog/catalog.css';

// «Haqqında» static pages (TZ v2 §3.İ) with the public forms (M3) on
// «Material təqdim etmək» and «Əlaqə».
export function AboutPage() {
  const { t } = useI18n();
  const { page } = useParams();
  const current = page as AboutPageId;
  if (!aboutPages.includes(current)) return <NotFoundBlock />;
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('about.title'), to: paths.about('missiya') }, { label: t(`nav.about.${current}`) }]} eyebrow={t('about.title')} title={t(`nav.about.${current}`)}>
        <p className="phead-lead">
          {brand.name} {t('about.lead')}
        </p>
      </PageHead>
      <div className="wrap layout section-pad">
        <nav className="side subnav" aria-label={t('nav.about')}>
          <ul>
            {aboutPages.map((p) => (
              <li key={p}>
                <Link className={p === current ? 'facet-opt on' : 'facet-opt'} to={paths.about(p)} aria-current={p === current ? 'page' : undefined}>
                  {t(`nav.about.${p}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="results">
          <TextPage slug={aboutPageSlug[current]} title={t(`nav.about.${current}`)} />
          {current === 'redaksiya' && <SourcePolicy />}
          {current === 'teqdim' && <SubmitMaterialForm />}
          {current === 'elaqe' && <ContactForm />}
        </div>
      </div>
    </div>
  );
}

// Source-status legend of the editorial page (prototype «Mənbə siyasəti»).
function SourcePolicy() {
  const { t } = useI18n();
  const rows = [
    ['confirmed', t('about.policy.confirmed')],
    ['checking', t('about.policy.checking')],
    ['oral', t('about.policy.oral')],
  ] as const;
  return (
    <section className="panel source-policy" aria-labelledby="source-policy">
      <h2 id="source-policy">{t('about.policy.title')}</h2>
      <ul className="rows">
        {rows.map(([status, text]) => (
          <li key={status}>
            <StatusBadge status={status} />
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
