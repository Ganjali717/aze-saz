import { Link } from 'react-router-dom';
import { useI18n } from '../i18n/context';

export function NotFoundPage() {
  const { t } = useI18n();
  return (
    <main className="page wrap not-found">
      <h1>{t('notFound.title')}</h1>
      <p className="muted">{t('notFound.text')}</p>
      <Link className="btn" to="/">
        {t('notFound.home')}
      </Link>
    </main>
  );
}
