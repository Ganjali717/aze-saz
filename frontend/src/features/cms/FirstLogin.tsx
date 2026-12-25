import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { useI18n } from '../../i18n/context';
import { cms, type Principal } from './api';
import { CODE_LENGTH, CodeInput } from './CodeInput';
import { loginError } from './loginError';
import { AppKey, RecoveryCodes, Step } from './TwoFactor';

const EMPTY = Array.from({ length: CODE_LENGTH }, () => '');

/** The first sign-in: the authenticator is set up here, in the editor's own
 * browser. A cookie of 15 minutes holds the place; it opens nothing else. */
export function FirstLogin({ onDone, onEnd }: { onDone: (user: Principal) => void; onEnd: (message: string) => void }) {
  const { t } = useI18n();
  const q = useQuery({
    queryKey: ['cms', 'enrol'],
    queryFn: () => cms<{ email: string; secret: string; uri: string }>('POST', '/cms/enrol/open'),
    retry: false, staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false,
  });
  const [digits, setDigits] = useState(EMPTY);
  const [tries, setTries] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ user: Principal; recoveryCodes: string[] } | null>(null);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { head.current?.focus(); }, []);
  const ended = q.error;
  useEffect(() => { if (ended) onEnd(t('cms.fa.ended')); }, [ended, onEnd, t]);
  if (done) return <RecoveryCodes codes={done.recoveryCodes} email={done.user.email} next={t('cms.fa.enter')} onNext={() => { onDone(done.user); }} />;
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
      setDone(await cms<{ user: Principal; recoveryCodes: string[] }>('POST', '/cms/enrol/confirm', { code }));
    } catch (err) {
      if (err instanceof ApiError && err.code === 'unauthorized') {
        onEnd(t('cms.fa.ended'));
        return;
      }
      setError(err instanceof ApiError && err.code === 'invalid_credentials' ? t('cms.fa.wrong') : loginError(err, t));
      setDigits(EMPTY);
      setTries((n) => n + 1);
      setBusy(false);
    }
  };
  return (
    <form className="cms-fa" onSubmit={(e) => void submit(e)}>
      <h2 ref={head} tabIndex={-1}>{t('cms.fa.title')}</h2>
      <p>{t('cms.fa.why')}</p>
      {!q.data ? <p role="status">{t('page.loading')}</p> : (
        <>
          <Step n={1} title={t('cms.fa.step1')}><p>{t('cms.fa.step1Note')}</p></Step>
          <Step n={2} title={t('cms.fa.step2')}><AppKey secret={q.data.secret} uri={q.data.uri} /></Step>
          <Step n={3} title={t('cms.fa.step3')}>
            <CodeInput key={tries} digits={digits} onChange={setDigits} invalid={error !== ''} quiet={tries === 0} />
          </Step>
          {error && <p id="cms-login-error" className="cms-auth-error" role="alert">{error}</p>}
          <button className="cms-btn primary" disabled={busy}>{t('cms.fa.confirm')}</button>
        </>
      )}
    </form>
  );
}
