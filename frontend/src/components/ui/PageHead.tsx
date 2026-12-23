import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { useHead, type HeadOptions } from '../../lib/head';

export interface Crumb {
  label: string;
  to?: string;
}

// Section header with breadcrumbs (prototype `.phead`). Also sets the
// page's <head> (title = heading, plus `head` overrides: description,
// JSON-LD), so every page with a header gets SEO tags.
export function PageHead({
  crumbs,
  eyebrow,
  title,
  head,
  children,
}: {
  crumbs: Crumb[];
  eyebrow: string;
  title: string;
  head?: Omit<HeadOptions, 'title'>;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  useHead({ title, ...head });
  return (
    <div className="phead dots">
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
        {eyebrow && <p className="eyebrow eyebrow--gold">{eyebrow}</p>}
        <h1>{title}</h1>
        {children}
      </div>
    </div>
  );
}
