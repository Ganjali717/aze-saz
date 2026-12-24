import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/client';
import type { MessageKey } from '../../i18n/az';
import { azCms } from '../../i18n/azCms';
import { translate } from '../../i18n/translate';
import { en } from '../../i18n/en';
import { ru } from '../../i18n/ru';
import { loginError } from './loginError';

const t = (k: MessageKey) => translate('az', k);

describe('loginError', () => {
  it('names the portal address on 403 bad_origin', () => {
    const err = new ApiError(403, 'bad_origin', 'request origin is not allowed', 'https://staging.example.az');
    expect(loginError(err, t)).toBe('Bu ünvandan giriş mümkün deyil. Portalı https://staging.example.az ünvanında açın.');
  });
  it('keeps the other messages', () => {
    expect(loginError(new ApiError(401, 'unauthorized', ''), t)).toBe(azCms['cms.login.wrong']);
    expect(loginError(new ApiError(429, 'locked', ''), t)).toBe(azCms['cms.login.locked']);
    expect(loginError(new ApiError(403, 'forbidden', ''), t)).toBe(azCms['cms.login.failed']);
    expect(loginError(new Error('x'), t)).toBe(azCms['cms.login.failed']);
  });
  it('has the message in three languages', () => {
    for (const m of [azCms, en, ru]) expect(m['cms.login.badOrigin']).toContain('{url}');
  });
});
