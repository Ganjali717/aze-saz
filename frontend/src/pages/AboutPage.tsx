import { Link, useParams } from 'react-router-dom';
import { aboutPages, paths, type AboutPage as AboutPageId } from '../app/paths';
import { NotFoundBlock } from '../components/ui/NotFoundBlock';
import { PageHead } from '../components/ui/PageHead';
import { aboutPageSlug } from '../features/about/pages';
import { TextPage } from '../features/about/TextPage';
import { useI18n } from '../i18n/context';
import '../features/catalog/catalog.css';

// «Haqqında» static pages (TZ v2 §3.İ). Public forms (submit material,
// contact) are not built: they need a security review (EM stop rule) and
// an API; the page text explains the channel meanwhile.
export function AboutPage() {
  const { t } = useI18n();
  const { page } = useParams();
  const current = page as AboutPageId;
  if (!aboutPages.includes(current)) return <NotFoundBlock />;
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('nav.about'), to: paths.about('missiya') }, { label: t(`nav.about.${current}`) }]} eyebrow={t('nav.about')} title={t(`nav.about.${current}`)} />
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
          <TextPage slug={aboutPageSlug[current]} />
          {(current === 'teqdim' || current === 'elaqe') && <p className="notice notice--info">{t('about.formSoon')}</p>}
        </div>
      </div>
    </div>
  );
}
