import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { brand } from '../../config/brand';
import { useI18n } from '../../i18n/context';
import { BrandLink } from './BrandLink';

const YEAR = 2026; // launch year of the portal; the © line does not follow the clock

export function Footer() {
  const { t } = useI18n();
  const { credit } = brand;
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="fgrid">
          <div>
            <BrandLink onDark />
            <p className="footer-about">{t('footer.about')}</p>
          </div>
          <nav aria-labelledby="f-heritage">
            <h2 id="f-heritage">{t('footer.heritage')}</h2>
            <Link to={paths.ashiqs()}>{t('nav.ashiqs')}</Link>
            <Link to={paths.havas()}>{t('nav.havas')}</Link>
            <Link to={paths.poems()}>{t('nav.poems')}</Link>
            <Link to={paths.instruments()}>{t('nav.ashiqs.instruments')}</Link>
            <Link to={paths.goyce()}>{t('nav.goyce')}</Link>
          </nav>
          <nav aria-labelledby="f-archive">
            <h2 id="f-archive">{t('footer.archive')}</h2>
            <Link to={paths.library()}>{t('nav.library')}</Link>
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
            <Link to={paths.about('elaqe')}>{t('nav.about.elaqe')}</Link>
          </nav>
        </div>
        <div className="fbottom">
          <span>
            © {YEAR} {brand.fullName}
          </span>
          <span className="fbottom-legal">
            <Link to={paths.about('huquq')}>{t('footer.terms')}</Link>
            <span aria-hidden="true"> · </span>
            <Link to={`${paths.about('huquq')}#mexfilik`}>{t('footer.privacy')}</Link>
          </span>
          <span className="credit">
            {credit.label}:{' '}
            {credit.url ? (
              <a href={credit.url} rel="author noopener" target="_blank">
                {credit.name}
              </a>
            ) : (
              credit.name
            )}
          </span>
        </div>
      </div>
    </footer>
  );
}
