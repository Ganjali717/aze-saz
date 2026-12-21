import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';

export interface Crumb {
  label: string;
  to?: string;
}

// Section header with breadcrumbs (prototype `.phead`).
export function PageHead({ crumbs, eyebrow, title, children }: { crumbs: Crumb[]; eyebrow: string; title: string; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="phead pattern">
      <div className="wrap">
        <nav className="crumbs" aria-label={t('common.breadcrumbs')}>
          <ol>
            <li>
              <Link to={paths.home()}>{t('header.home')}</Link>
            </li>
            {crumbs.map((c, i) => (
              <li key={`${String(i)}-${c.label}`}>
                {c.to && i < crumbs.length - 1 ? (
                  <Link to={c.to}>{c.label}</Link>
                ) : (
                  <span aria-current={i === crumbs.length - 1 ? 'page' : undefined}>{c.label}</span>
                )}
              </li>
            ))}
          </ol>
        </nav>
        <p className="eyebrow eyebrow--gold">{eyebrow}</p>
        <h1>{title}</h1>
        {children}
      </div>
    </div>
  );
}
