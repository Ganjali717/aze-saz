import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { cms } from './api';
import { AuthFrame } from './AuthFrame';
import { CODE_LENGTH, CodeInput } from './CodeInput';
import { errorText } from './errors';

const EMPTY = Array.from({ length: CODE_LENGTH }, () => '');

/** Where the letter leads: /cms/reset#<token>. A new password and the code
 * of the phone, or a recovery code; without an authenticator the way goes on
 * to its set-up. */
export function ResetPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [token] = useState(() => window.location.hash.slice(1));
  const q = useQuery({ queryKey: ['reset', token], queryFn: () => cms<{ email: string; code: boolean }>('POST', '/cms/reset/open', { token }), retry: false, staleTime: Infinity, refetchOnWindowFocus: false });
  const [password, setPassword] = useState('');
  const [digits, setDigits] = useState(EMPTY);
  const [recovery, setRecovery] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const v = q.data;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const code = v?.code ? (recovery ?? digits.join('')) : '';
    if (v?.code && recovery === null && code.length < CODE_LENGTH) {
      setError(t('cms.login.codeShort'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const r = await cms<{ next: string }>('POST', '/cms/reset/use', { token, password, code });
      // The link is used up: it should not stay in the address.
      window.history.replaceState(null, '', window.location.pathname);
      if (r.next === 'enrol') {
        void navigate(paths.cmsLogin(), { replace: true, state: { enrol: true } });
        return;
      }
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'invalid_credentials' ? t('cms.reset.wrong') : errorText(err, t));
      setDigits(EMPTY);
      setTries((n) => n + 1);
    }
    setBusy(false);
  };
  return (
    <AuthFrame about={t('cms.login.about')} note={t('cms.join.once')}>
      {done ? (
        <div className="cms-join-done" role="status">
          <h2>{t('cms.reset.done')}</h2>
          <p>{t('cms.reset.doneNote')}</p>
          <Link className="cms-btn primary" to={paths.cmsLogin()}>{t('cms.login.submit')}</Link>
        </div>
      ) : q.isError ? (
        <div className="cms-join-done" role="alert">
          <h2>{t('cms.join.bad')}</h2>
          <p>{t('cms.reset.bad')}</p>
          <Link className="cms-btn primary" to={paths.cmsForgot()}>{t('cms.reset.again')}</Link>
        </div>
      ) : !v ? <p role="status">{t('page.loading')}</p> : (
        <form onSubmit={(e) => void submit(e)}>
          <h2>{t('cms.join.password')}</h2>
          <p>{v.email}</p>
          <input type="hidden" name="username" autoComplete="username" value={v.email} readOnly />
          <div className="cms-auth-fields">
            <label>
              {t('cms.join.newPassword')}
              <input type="password" required autoFocus minLength={12} maxLength={256} autoComplete="new-password" value={password} onChange={(e) => { setPassword(e.target.value); }} />
            </label>
            {v.code && recovery !== null && (
              <label>
                {t('cms.fa.recovery')}
                <input autoFocus required autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={16} value={recovery} onChange={(e) => { setRecovery(e.target.value); }} />
              </label>
            )}
          </div>
          {v.code && recovery === null && (
            <>
              <p>{t('cms.join.yourCode')}</p>
              <CodeInput key={tries} digits={digits} onChange={setDigits} invalid={error !== ''} quiet />
            </>
          )}
          {error && <p id="cms-login-error" className="cms-auth-error" role="alert">{error}</p>}
          <button className="cms-btn primary" disabled={busy}>{t('cms.save')}</button>
          {v.code && (
            <>
              <div className="cms-auth-row">
                <button type="button" onClick={() => { setRecovery(recovery === null ? '' : null); setError(''); setDigits(EMPTY); }}>{t(recovery === null ? 'cms.fa.useRecovery' : 'cms.fa.useApp')}</button>
              </div>
              <p className="cms-auth-note">{t('cms.reset.lost')}</p>
            </>
          )}
        </form>
      )}
    </AuthFrame>
  );
}
