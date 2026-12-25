import type { ReactNode } from 'react';
import { useI18n } from '../../i18n/context';

// Loading / error / empty / results for a catalog list, with "show more".
export function ListBody({
  loading,
  error,
  onRetry,
  empty,
  onReset,
  hasMore,
  loadingMore,
  moreError = false,
  onMore,
  skeletons = 6,
  cols = 3,
  children,
}: {
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  empty: boolean;
  onReset?: () => void;
  hasMore: boolean;
  loadingMore: boolean;
  /** The next page failed: what is loaded stays, the button tries again. */
  moreError?: boolean;
  onMore: () => void;
  skeletons?: number;
  cols?: 2 | 3 | 4;
  children: ReactNode;
}) {
  const { t } = useI18n();
  if (error) {
    return (
      <div className="notice" role="alert">
        {t('list.error')}{' '}
        <button type="button" className="link" onClick={onRetry}>
          {t('common.retry')}
        </button>
      </div>
    );
  }
  if (loading) {
    return (
      <div className={`grid g${cols}`} aria-busy="true">
        {Array.from({ length: skeletons }, (_, i) => (
          <div key={i} className="card skeleton" aria-hidden="true" />
        ))}
      </div>
    );
  }
  if (empty) {
    return (
      <div className="empty" role="status">
        <p>{t('list.empty')}</p>
        {onReset && (
          <button type="button" className="btn light" onClick={onReset}>
            {t('list.reset')}
          </button>
        )}
      </div>
    );
  }
  return (
    <>
      {children}
      {hasMore && (
        <div className="more">
          {moreError && <p role="alert">{t('list.moreError')}</p>}
          <button type="button" className="btn light" onClick={onMore} disabled={loadingMore}>
            {loadingMore ? t('page.loading') : t(moreError ? 'common.retry' : 'list.more')}
          </button>
        </div>
      )}
    </>
  );
}
