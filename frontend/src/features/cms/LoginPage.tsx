import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { paths } from '../../app/paths';
import { brand } from '../../config/brand';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys, setCsrf, type Principal } from './api';
import { CODE_LENGTH, CodeInput } from './CodeInput';
import { FirstLogin } from './FirstLogin';
import { loginError } from './loginError';
import { Icon } from '../../components/ui/Icon';
import { ArrowLeft } from '../../components/ui/icons';
import logoUrl from '../../assets/brand/logo-mark.svg';

const EMPTY = Array.from({ length: CODE_LENGTH }, () => '');
const STEP_SECONDS = 30; // RFC 6238, as in the authenticator apps

// Sign-in after mockup A01: e-mail and password, then the authenticator
// code. The server checks all three in one request and never says which was
// wrong. The first step only asks whether this account has yet to set up its
// authenticator: everybody else gets the same answer, so it tells nobody
// whether an account or a password exists.
export function LoginPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [step, setStep] = useState<1 | 2 | 'enrol'>(1);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [digits, setDigits] = useState(EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tries, setTries] = useState(0);
  // A recovery code instead of the app; null = the app.
  const [recovery, setRecovery] = useState<string | null>(null);
  const emailBox = useRef<HTMLInputElement>(null);

  const enter = (user: Principal) => {
    setCsrf(user.csrfToken);
    qc.setQueryData(cmsKeys.session, user);
    void navigate(paths.cms(), { replace: true });
  };
  const ended = useCallback((message: string) => {
    setStep(1);
    setError(message);
  }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (step === 1) {
      setBusy(true);
      try {
        const s = await cms<{ next: string }>('POST', '/cms/login/start', { email: email.trim(), password });
        setStep(s.next === 'enrol' ? 'enrol' : 2);
      } catch (err) {
        setError(loginError(err, t));
      }
      setBusy(false);
      return;
    }
    const code = recovery ?? digits.join('');
    if (recovery === null && code.length < CODE_LENGTH) {
      setError(t('cms.login.codeShort'));
      return;
    }
    setBusy(true);
    try {
      const s = await cms<{ user: Principal }>('POST', '/cms/login', { email: email.trim(), password, code });
      enter(s.user);
    } catch (err) {
      setError(loginError(err, t));
      setDigits(EMPTY);
      setTries((n) => n + 1);
      setBusy(false);
    }
  };
  const back = () => {
    setStep(1);
    setDigits(EMPTY);
    setRecovery(null);
    setError('');
    window.requestAnimationFrame(() => emailBox.current?.focus());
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
          <p>{t('cms.login.about')}</p>
        </div>
        <small>{t('cms.login.accounts')}</small>
      </section>
      <section className="cms-auth-form">
        {step === 'enrol' ? <FirstLogin onDone={enter} onEnd={ended} /> : <form onSubmit={(e) => void submit(e)}>
          <div className="cms-auth-steps" role="img" aria-label={t('cms.login.step').replace('{n}', String(step))}>
            <span className="on" />
            <span className={step === 2 ? 'on' : undefined} />
          </div>
          <h2>{t(step === 1 ? 'cms.login.title' : 'cms.login.codeTitle')}</h2>
          {/* Stays in the page on step 2: password managers save it with the form. */}
          <div className="cms-auth-fields" hidden={step === 2}>
            <label>
              {t('cms.login.email')}
              <input ref={emailBox} name="email" type="email" autoComplete="username" autoFocus required maxLength={254} value={email} onChange={(e) => { setEmail(e.target.value); }} />
            </label>
            <label>
              {t('cms.login.password')}
              <input name="password" type="password" autoComplete="current-password" required maxLength={256} value={password} onChange={(e) => { setPassword(e.target.value); }} />
            </label>
          </div>
          {step === 2 && (
            <>
              <p>
                {email.split('@')[0]}@… · {t(recovery === null ? 'cms.login.codeHint' : 'cms.fa.recoveryHint')}
              </p>
              {/* A new key after a refusal: the first box takes the focus. */}
              {recovery === null ? <CodeInput key={tries} digits={digits} onChange={setDigits} invalid={error !== ''} /> : (
                <div className="cms-auth-fields">
                  <label>
                    {t('cms.fa.recovery')}
                    <input autoFocus required autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={16} value={recovery} aria-invalid={error !== '' || undefined} aria-describedby={error ? 'cms-login-error' : undefined} onChange={(e) => { setRecovery(e.target.value); }} />
                  </label>
                </div>
              )}
            </>
          )}
          {error && (
            <p id="cms-login-error" className="cms-auth-error" role="alert">
              {error}
            </p>
          )}
          <button className="cms-btn primary" disabled={busy}>
            {t(step === 1 ? 'cms.login.next' : 'cms.login.submit')}
          </button>
          {step === 2 && (
            <>
              <div className="cms-auth-row">
                <button type="button" onClick={back}>
                  <Icon of={ArrowLeft} size={16} side="before" />{t('cms.login.back')}
                </button>
                {recovery === null && <Countdown />}
              </div>
              <div className="cms-auth-row">
                <button type="button" onClick={() => { setRecovery(recovery === null ? '' : null); setError(''); setDigits(EMPTY); }}>{t(recovery === null ? 'cms.fa.useRecovery' : 'cms.fa.useApp')}</button>
              </div>
              <p className="cms-auth-note">{t('cms.login.lost')}</p>
            </>
          )}
        </form>}
      </section>
    </main>
  );
}

/** Seconds until the authenticator shows the next code. */
function Countdown() {
  const { t } = useI18n();
  const left = () => STEP_SECONDS - (Math.floor(Date.now() / 1000) % STEP_SECONDS);
  const [n, setN] = useState(left);
  useEffect(() => {
    const id = window.setInterval(() => { setN(left()); }, 1000);
    return () => { window.clearInterval(id); };
  }, []);
  return <span>{t('cms.login.renews').replace('{n}', String(n))}</span>;
}
