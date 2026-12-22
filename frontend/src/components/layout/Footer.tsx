import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { brand } from '../../config/brand';
import { useI18n } from '../../i18n/context';
import { useSite } from '../../api/site';
import { pick, type FooterDoc } from '../../features/nav/applyMenu';
import { BrandLink } from './BrandLink';
import { NavTo } from './SubLink';

const YEAR = 2026; // launch year of the portal; the © line does not follow the clock

export function Footer() {
  const { t, lang } = useI18n();
  const { credit } = brand;
  // Editors' footer (CMS «Menyu»): about text and link columns replace the
  // built-in ones when set.
  const doc = useSite()?.extra.footer as FooterDoc | undefined;
  const cols = doc?.columns?.length ? doc.columns : null;
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="fgrid">
          <div>
            <BrandLink onDark />
            <p className="footer-about">{doc?.about ? pick(doc.about, lang) : t('footer.about')}</p>
          </div>
          {cols
            ? cols.map((c, i) => (
                <nav key={i} aria-labelledby={`f-col-${i}`}>
                  <h2 id={`f-col-${i}`}>{pick(c.title, lang)}</h2>
                  {c.links.map((l) => (
                    <NavTo key={l.to} to={l.to}>
                      {pick(l.label, lang)}
                    </NavTo>
                  ))}
                </nav>
              ))
            : (
              <>
          <nav aria-labelledby="f-heritage">
            <h2 id="f-heritage">{t('footer.heritage')}</h2>
            <Link to={paths.ashiqs()}>{t('footer.ashiqs')}</Link>
            <Link to={paths.havas()}>{t('footer.havas')}</Link>
            <Link to={paths.poems()}>{t('footer.poems')}</Link>
            <Link to={paths.notations()}>{t('footer.notations')}</Link>
            <Link to={paths.goyce()}>{t('footer.goyce')}</Link>
          </nav>
          <nav aria-labelledby="f-archive">
            <h2 id="f-archive">{t('footer.archive')}</h2>
            <Link to={paths.library()}>{t('footer.library')}</Link>
            <Link to={paths.media()}>{t('nav.archive.media')}</Link>
            <Link to={paths.archive()}>{t('nav.archive.digital')}</Link>
            <Link to={paths.lessons()}>{t('nav.lessons')}</Link>
            <Link to={paths.news()}>{t('nav.news')}</Link>
          </nav>
          <nav aria-labelledby="f-portal">
            <h2 id="f-portal">{t('footer.portal')}</h2>
            <Link to={paths.about('missiya')}>{t('nav.about.missiya')}</Link>
            <Link to={paths.about('redaksiya')}>{t('nav.about.redaksiya')}</Link>
            <Link to={paths.about('terefdaslar')}>{t('nav.about.terefdaslar')}</Link>
            <Link to={paths.about('teqdim')}>{t('nav.about.teqdim')}</Link>
            <Link to={paths.about('huquq')}>{t('nav.about.huquq')}</Link>
          </nav>
              </>
            )}
        </div>
        <div className="fbottom">
          <span>
            © {YEAR} {brand.name}
          </span>
          <Link className="fbottom-legal" to={paths.about('huquq')}>
            {t('footer.legal')}
          </Link>
          <span className="credit">
            {credit.label}{' '}
            {credit.url ? (
              <a className="credit-name" href={credit.url} rel="author noopener" target="_blank">
                {credit.name}
              </a>
            ) : (
              <span className="credit-name">{credit.name}</span>
            )}
          </span>
        </div>
      </div>
    </footer>
  );
}
