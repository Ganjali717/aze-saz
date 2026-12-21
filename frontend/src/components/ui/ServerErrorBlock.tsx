import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { useHead } from '../../lib/head';

// The 500 page: something broke on our side; reload or go home.
export function ServerErrorBlock() {
  const { t } = useI18n();
  useHead({ title: t('serverError.title'), noindex: true });
  return (
    <div className="wrap not-found" role="alert">
      <h1>{t('serverError.title')}</h1>
      <p className="muted">{t('serverError.text')}</p>
      <div className="actions-row">
        <button
          type="button"
          className="btn"
          onClick={() => {
            window.location.reload();
          }}
        >
          {t('serverError.reload')}
        </button>
        <Link className="btn light" to={paths.home()}>
          {t('notFound.home')}
        </Link>
      </div>
    </div>
  );
}
