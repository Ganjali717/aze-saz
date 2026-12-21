import { useI18n } from '../../i18n/context';

// Loading / error / empty for a sub-list inside a tab. Renders nothing when
// the list has items.
export function SubState({ loading, error, empty, retry }: { loading: boolean; error: boolean; empty: boolean; retry: () => void }) {
  const { t } = useI18n();
  if (loading) return <div className="sub-skeleton skeleton" aria-busy="true" />;
  if (error)
    return (
      <div className="notice" role="alert">
        {t('list.error')}{' '}
        <button type="button" className="link" onClick={retry}>
          {t('common.retry')}
        </button>
      </div>
    );
  if (empty) return <p className="muted">{t('profile.emptyTab')}</p>;
  return null;
}
