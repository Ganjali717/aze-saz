import { useCallback, useState } from 'react';
import { ApiError } from '../../api/client';
import { useI18n } from '../../i18n/context';
import { sendForm } from './sendForm';

/** The text of a field of a form, without the spaces around it. */
export const field = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === 'string' ? v.trim() : '';
};

/** Sends a public form (TZ v2 §8, SECURITY.md §5a): Turnstile, honeypot and
 * the server's rate limit; nothing is published automatically. */
export function useSubmit(url: '/submissions' | '/contact') {
  const { t } = useI18n();
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const onToken = useCallback((v: string) => { setToken(v); }, []);
  const submit = async (body: Record<string, unknown>, files: File[] = [], onProgress?: (n: number) => void) => {
    setError('');
    setBusy(true);
    try {
      await sendForm(url, { ...body, turnstileToken: token }, files, onProgress);
      setDone(true);
      return true;
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      const badFile = files.length > 0 && err instanceof ApiError && err.message.startsWith('file');
      setError(
        status === 429
          ? t('form.error.rate')
          : status === 400
            ? t('form.error.captcha')
            : status === 422
              ? t(badFile ? 'form.error.files' : 'form.error.invalid')
              : status === 413
                ? t('form.error.tooBig')
                : t('form.error.failed'),
      );
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { onToken, error, done, setDone, busy, submit, ready: token !== '' };
}
