import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/client';
import { az } from '../../i18n/az';
import { en } from '../../i18n/en';
import { ru } from '../../i18n/ru';
import { loginError } from './loginError';

const t = (k: keyof typeof az) => az[k];

describe('loginError', () => {
  it('names the portal address on 403 bad_origin', () => {
    const err = new ApiError(403, 'bad_origin', 'request origin is not allowed', 'https://staging.example.az');
    expect(loginError(err, t)).toBe('Bu ünvandan giriş mümkün deyil. Portalı https://staging.example.az ünvanında açın.');
  });
  it('keeps the other messages', () => {
    expect(loginError(new ApiError(401, 'unauthorized', ''), t)).toBe(az['cms.login.wrong']);
    expect(loginError(new ApiError(429, 'locked', ''), t)).toBe(az['cms.login.locked']);
    expect(loginError(new ApiError(403, 'forbidden', ''), t)).toBe(az['cms.login.failed']);
    expect(loginError(new Error('x'), t)).toBe(az['cms.login.failed']);
  });
  it('has the message in three languages', () => {
    for (const m of [az, en, ru]) expect(m['cms.login.badOrigin']).toContain('{url}');
  });
});
