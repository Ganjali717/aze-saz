import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { useHead } from '../../lib/head';

export function NotFoundBlock() {
  const { t } = useI18n();
  useHead({ title: t('notFound.title'), noindex: true });
  return (
    <div className="wrap not-found" role="status">
      <h1>{t('notFound.title')}</h1>
      <p className="muted">{t('notFound.text')}</p>
      <Link className="btn" to={paths.home()}>
        {t('notFound.home')}
      </Link>
    </div>
  );
}
