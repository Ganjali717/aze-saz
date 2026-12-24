import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight, Mail } from '../../components/ui/icons';

// TZ v2 §2: the call for photos, recordings and manuscripts stays.
export function SubmitCall() {
  const { t } = useI18n();
  return (
    <section className="blk blk--flush" aria-labelledby="home-submit">
      <div className="wrap">
        <div className="feature f1 feature--wide">
          <span className="bgglyph" aria-hidden="true">
            <Icon of={Mail} />
          </span>
          <p className="eyebrow eyebrow--gold">{t('home.submit.eyebrow')}</p>
          <h2 id="home-submit">{t('home.submit.title')}</h2>
          <p>{t('home.submit.text')}</p>
          <div>
            <Link className="btn gold" to={paths.about('teqdim')}>
              {t('top.submit')}<Icon of={ArrowRight} size={16} side="after" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
