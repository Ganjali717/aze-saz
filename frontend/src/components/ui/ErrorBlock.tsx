import { useI18n } from '../../i18n/context';

export function ErrorBlock({ onRetry }: { onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <div className="wrap">
      <div className="notice" role="alert">
        {t('page.error')}{' '}
        <button type="button" className="link" onClick={onRetry}>
          {t('common.retry')}
        </button>
      </div>
    </div>
  );
}
