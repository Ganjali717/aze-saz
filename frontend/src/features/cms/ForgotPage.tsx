import { useQuery } from '@tanstack/react-query';
import { useCallback, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { queries } from '../../api/queries';
import { paths } from '../../app/paths';
import { Icon } from '../../components/ui/Icon';
import { ArrowLeft } from '../../components/ui/icons';
import { useI18n } from '../../i18n/context';
import { Turnstile } from '../forms/Turnstile';
import { cms } from './api';
import { AuthFrame } from './AuthFrame';

/** «Şifrəni unutmusunuz?»: asks for a link by mail. The answer never tells
 * whether the address has an account. */
export function ForgotPage() {
  const { t } = useI18n();
  const config = useQuery(queries.config());
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [state, setState] = useState<'' | 'busy' | 'done'>('');
  const [error, setError] = useState('');
  const onToken = useCallback((v: string) => { setToken(v); }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setState('busy');
    setError('');
    try {
      await cms('POST', '/cms/reset/request', { email: email.trim(), turnstileToken: token });
      setState('done');
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      setError(t(status === 429 ? 'cms.login.locked' : status === 400 ? 'form.error.captcha' : 'cms.login.failed'));
      setState('');
    }
  };
  const back = <Link className="cms-auth-back" to={paths.cmsLogin()}><Icon of={ArrowLeft} size={16} side="before" />{t('cms.reset.back')}</Link>;
  return (
    <AuthFrame about={t('cms.login.about')} note={t('cms.login.accounts')}>
      {config.isPending ? <p role="status">{t('page.loading')}</p> : !config.data?.passwordReset ? (
        // Without mail nothing breaks: the page says whom to ask.
        <div className="cms-join-done">
          <h2>{t('cms.reset.forgot')}</h2>
          <p>{t('cms.reset.askAdmin')}</p>
          {back}
        </div>
      ) : state === 'done' ? (
        <div className="cms-join-done" role="status">
          <h2>{t('cms.reset.check')}</h2>
          <p>{t('cms.reset.sent')}</p>
          <p>{t('cms.reset.sentNote')}</p>
          {back}
        </div>
      ) : (
        <form onSubmit={(e) => void submit(e)}>
          <h2>{t('cms.reset.forgot')}</h2>
          <p>{t('cms.reset.why')}</p>
          <div className="cms-auth-fields">
            <label>
              {t('cms.login.email')}
              <input name="email" type="email" autoComplete="username" autoFocus required maxLength={254} value={email} onChange={(e) => { setEmail(e.target.value); }} />
            </label>
          </div>
          <Turnstile onToken={onToken} />
          {error && <p className="cms-auth-error" role="alert">{error}</p>}
          <button className="cms-btn primary" disabled={state === 'busy' || token === ''}>{t('cms.reset.send')}</button>
          {back}
        </form>
      )}
    </AuthFrame>
  );
}
