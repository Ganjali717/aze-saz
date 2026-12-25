import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { brand } from '../../config/brand';
import { useI18n } from '../../i18n/context';
import { cms, type Role } from './api';
import { CODE_LENGTH, CodeInput } from './CodeInput';
import { errorText } from './errors';
import { AppKey, RecoveryCodes } from './TwoFactor';
import logoUrl from '../../assets/brand/logo-mark.svg';

interface View {
  kind: 'invite' | 'totp' | 'password';
  email: string;
  name: string;
  role: Role;
  secret?: string;
  uri?: string;
}
const EMPTY = Array.from({ length: CODE_LENGTH }, () => '');

/** Where a link of the team leads: /cms/devet#<token>. A new editor sets a
 * password and the authenticator; the same page changes one of the two with
 * the help of the other. The account does not exist before the first right
 * code. */
export function JoinPage() {
  const { t } = useI18n();
  const [token] = useState(() => window.location.hash.slice(1));
  const q = useQuery({ queryKey: ['join', token], queryFn: () => cms<View>('POST', '/cms/link/open', { token }), retry: false, staleTime: Infinity, refetchOnWindowFocus: false });
  const [name, setName] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [digits, setDigits] = useState(EMPTY);
  const [tries, setTries] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [codes, setCodes] = useState<string[]>([]);
  const v = q.data;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const code = digits.join('');
    if (code.length < CODE_LENGTH) {
      setError(t('cms.login.codeShort'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const r = await cms<{ recoveryCodes: string[] }>('POST', '/cms/link/use', { token, name: name ?? v?.name ?? '', password, code });
      // The link is used up: it should not stay in the address.
      window.history.replaceState(null, '', window.location.pathname);
      setCodes(r.recoveryCodes);
      setDone(true);
    } catch (err) {
      setError(errorText(err, t));
      setDigits(EMPTY);
      setTries((n) => n + 1);
    }
    setBusy(false);
  };
  return (
    <main className="cms-auth">
      <section className="cms-auth-brand">
        <div className="cms-auth-mark">
          <img className="cms-mark cms-mark--logo" src={logoUrl} alt="" width={40} height={40} aria-hidden="true" />
          <span className="cms-auth-name">
            <b>{brand.name}</b>
            <span className="cms-auth-tagline">{brand.tagline}</span>
          </span>
        </div>
        <div>
          <h1>
            {t('cms.brand')}
            <br />
            <i>{t('cms.login.desk')}</i>
          </h1>
          <p>{t('cms.join.about')}</p>
        </div>
        <small>{t('cms.join.once')}</small>
      </section>
      <section className="cms-auth-form">
        {codes.length > 0 ? (
          <RecoveryCodes codes={codes} email={v?.email ?? ''} next={t('cms.login.next')} onNext={() => { setCodes([]); }} />
        ) : done ? (
          <div className="cms-join-done" role="status">
            <h2>{t(v?.kind === 'invite' ? 'cms.join.welcome' : 'cms.join.changed')}</h2>
            <p>{t('cms.join.next')}</p>
            <Link className="cms-btn primary" to={paths.cmsLogin()}>{t('cms.login.submit')}</Link>
          </div>
        ) : q.isError ? (
          <div className="cms-join-done" role="alert">
            <h2>{t('cms.join.bad')}</h2>
            <p>{t('cms.join.badNote')}</p>
          </div>
        ) : !v ? (
          <p role="status">{t('page.loading')}</p>
        ) : (
          <form onSubmit={(e) => void submit(e)}>
            <h2>{t(`cms.join.${v.kind}`)}</h2>
            <p>
              {v.email} · {t(`cms.role.${v.role}`)}
            </p>
            <input type="hidden" name="username" autoComplete="username" value={v.email} readOnly />
            <div className="cms-auth-fields">
              {v.kind === 'invite' && (
                <label>
                  {t('cms.team.name')}
                  <input required autoComplete="name" maxLength={80} value={name ?? v.name} onChange={(e) => { setName(e.target.value); }} />
                </label>
              )}
              <label>
                {t(v.kind === 'totp' ? 'cms.join.yourPassword' : 'cms.join.newPassword')}
                <input type="password" required minLength={v.kind === 'totp' ? undefined : 12} maxLength={256} autoComplete={v.kind === 'totp' ? 'current-password' : 'new-password'} value={password} onChange={(e) => { setPassword(e.target.value); }} />
              </label>
            </div>
            {v.uri && v.secret && (
              <>
                <p>{t('cms.join.scan')}</p>
                <AppKey secret={v.secret} uri={v.uri} />
              </>
            )}
            <p>{t(v.uri ? 'cms.join.firstCode' : 'cms.join.yourCode')}</p>
            <CodeInput key={tries} digits={digits} onChange={setDigits} invalid={error !== ''} quiet={tries === 0} />
            {error && <p id="cms-login-error" className="cms-auth-error" role="alert">{error}</p>}
            <button className="cms-btn primary" disabled={busy}>{t(v.kind === 'invite' ? 'cms.join.create' : 'cms.save')}</button>
          </form>
        )}
      </section>
    </main>
  );
}
