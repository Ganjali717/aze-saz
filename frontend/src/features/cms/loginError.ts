import { ApiError } from '../../api/client';
import type { MessageKey } from '../../i18n/az';

/** loginError says why a sign-in failed. A request from another address
 * (an SSH tunnel, a raw IP) is refused by the server's origin check; the
 * message names the portal's own address instead of a generic failure. */
export function loginError(err: unknown, t: (key: MessageKey) => string): string {
  if (!(err instanceof ApiError)) return t('cms.login.failed');
  if (err.status === 429) return t('cms.login.locked');
  if (err.status === 401) return t('cms.login.wrong');
  if (err.status === 403 && err.code === 'bad_origin' && err.baseUrl) return t('cms.login.badOrigin').replace('{url}', err.baseUrl);
  return t('cms.login.failed');
}
