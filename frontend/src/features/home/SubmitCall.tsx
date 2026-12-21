import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';

// TZ v2 §2: the call for photos, recordings and manuscripts stays.
export function SubmitCall() {
  const { t } = useI18n();
  return (
    <section className="blk blk--flush" aria-labelledby="home-submit">
      <div className="wrap">
        <div className="feature f1 feature--wide">
          <span className="bgglyph" aria-hidden="true">
            ✉
          </span>
          <p className="eyebrow eyebrow--gold">{t('home.submit.eyebrow')}</p>
          <h2 id="home-submit">{t('home.submit.title')}</h2>
          <p>{t('home.submit.text')}</p>
          <div>
            <Link className="btn gold" to={paths.about('teqdim')}>
              {t('top.submit')} →
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
