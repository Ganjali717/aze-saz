import { Children, useState, type ReactNode } from 'react';
import { useI18n } from '../../i18n/context';

/** People or things side by side: up to three in a row, two on a tablet and
 * a phone. One or two keep their size at the left. Of a long list the first
 * `first` are shown, the others open in place. */
export function CardGrid({ first = 9, children }: { first?: number; children: ReactNode }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const all = Children.toArray(children);
  const shown = open ? all : all.slice(0, first);
  return (
    <>
      <div className="people three">{shown}</div>
      {shown.length < all.length && (
        <button type="button" className="btn light more" onClick={() => { setOpen(true); }}>
          {t('common.showAll')} ({all.length})
        </button>
      )}
    </>
  );
}
