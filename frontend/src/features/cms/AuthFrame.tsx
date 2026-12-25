import type { ReactNode } from 'react';
import logoUrl from '../../assets/brand/logo-mark.svg';
import { brand } from '../../config/brand';
import { useI18n } from '../../i18n/context';

/** The two halves of every page before the sign-in (mockup A01). */
export function AuthFrame({ about, note, children }: { about: string; note?: string; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <main className="cms-auth">
      <section className="cms-auth-brand">
        <div className="cms-auth-mark">
          <img className="cms-mark cms-mark--logo" src={logoUrl} alt="" width={40} height={40} aria-hidden="true" />
          <b>{brand.name}</b>
        </div>
        <div>
          <h1>
            {t('cms.brand')}
            <br />
            <i>{t('cms.login.desk')}</i>
          </h1>
          <p>{about}</p>
        </div>
        <small>{note}</small>
      </section>
      <section className="cms-auth-form">{children}</section>
    </main>
  );
}
