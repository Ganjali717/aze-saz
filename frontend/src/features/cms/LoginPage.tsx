import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys, setCsrf, type Principal } from './api';

// Sign-in: e-mail, password and the 6-digit authenticator code (M3).
export function LoginPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      const s = await cms<{ user: Principal }>('POST', '/cms/login', {
        email: str(f, 'email'),
        password: str(f, 'password'),
        code: str(f, 'code').replace(/\s/g, ''),
      });
      setCsrf(s.user.csrfToken);
      qc.setQueryData(cmsKeys.session, s.user);
      void navigate(paths.cms(), { replace: true });
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429 ? t('cms.login.locked') : err instanceof ApiError && err.status === 401 ? t('cms.login.wrong') : t('cms.login.failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="wrap section-pad cms-login">
      <div className="panel">
        <div className="eyebrow">{t('cms.eyebrow')}</div>
        <h1 className="cms-title">{t('cms.login.title')}</h1>
        <form className="form" onSubmit={(e) => void submit(e)}>
          <label>
            {t('cms.login.email')}
            <input name="email" type="email" autoComplete="username" required maxLength={254} />
          </label>
          <label>
            {t('cms.login.password')}
            <input name="password" type="password" autoComplete="current-password" required maxLength={256} />
          </label>
          <label>
            {t('cms.login.code')}
            <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required maxLength={7} />
          </label>
          {error && (
            <p className="note pom" role="alert">
              {error}
            </p>
          )}
          <button className="btn" disabled={busy}>
            {t('cms.login.submit')}
          </button>
        </form>
        <p className="muted cms-hint">{t('cms.login.hint')}</p>
      </div>
    </div>
  );
}

function str(f: FormData, k: string): string {
  const v = f.get(k);
  return typeof v === 'string' ? v : '';
}
