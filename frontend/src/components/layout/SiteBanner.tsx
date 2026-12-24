import { Link } from 'react-router-dom';
import { useSite } from '../../api/site';
import { useI18n } from '../../i18n/context';
import { Icon } from '../ui/Icon';
import { ArrowRight } from '../ui/icons';

// The announcement strip editors switch on in the CMS («Ayarlar»).
export function SiteBanner() {
  const { t } = useI18n();
  const b = useSite()?.banner;
  if (!b) return null;
  const external = b.link?.startsWith('https://');
  return (
    <div className={`site-banner ${b.level}`} role="region" aria-label={t('banner.label')}>
      <div className="wrap">
        <span>{b.text}</span>
        {b.link &&
          (external ? (
            <a href={b.link} rel="noopener" target="_blank">
              {t('banner.more')}<Icon of={ArrowRight} size={16} side="after" />
            </a>
          ) : (
            <Link to={b.link}>{t('banner.more')}<Icon of={ArrowRight} size={16} side="after" /></Link>
          ))}
      </div>
    </div>
  );
}
