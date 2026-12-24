import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { useHead, type HeadOptions } from '../../lib/head';

export interface Crumb {
  label: string;
  to?: string;
}

export interface PageHeadProps {
  crumbs: Crumb[];
  eyebrow: ReactNode;
  title: string;
  head?: Omit<HeadOptions, 'title'>;
  children?: ReactNode;
}

// The dark head of a page (mockups S01–S24): breadcrumbs, a line with a
// buta, the title, and butas scattered on the right. Also sets the page's
// <head> (title = heading, plus `head` overrides: description, JSON-LD).
export function PageHead({ crumbs, eyebrow, title, head, children }: PageHeadProps) {
  const { t } = useI18n();
  useHead({ title, ...head });
  return (
    <div className="phead strung">
      <span className="phead-butas" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => <i key={i} className="buta" />)}
      </span>
      <div className="wrap">
        <nav className="crumbs" aria-label={t('common.breadcrumbs')}>
          <ol>
            <li>
              <Link to={paths.home()}>{t('header.home')}</Link>
            </li>
            {crumbs.map((c, i) => (
              <li key={`${String(i)}-${c.label}`}>
                {c.to && i < crumbs.length - 1 ? <Link to={c.to}>{c.label}</Link> : <span aria-current={i === crumbs.length - 1 ? 'page' : undefined}>{c.label}</span>}
              </li>
            ))}
          </ol>
        </nav>
        {eyebrow && (
          <p className="eyebrow eyebrow--gold">
            <i className="buta" aria-hidden="true" />
            {eyebrow}
          </p>
        )}
        <h1>{title}</h1>
        {children}
      </div>
    </div>
  );
}
