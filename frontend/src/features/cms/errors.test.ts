/// <reference types="node" />
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/client';
import { translate } from '../../i18n/translate';
import type { MessageKey } from '../../i18n/az';
import { errorText, ruleFor } from './errors';

const t = (k: MessageKey) => translate('az', k);
const invalid = (msg: string) => errorText(new ApiError(422, 'invalid', msg), t);

// Every message of the server's checks, read from the Go code.
function serverMessages(): string[] {
  const backend = resolve(process.cwd(), '../backend/internal');
  const out = new Set<string>();
  for (const dir of ['cms', 'httpapi', 'store/postgres']) {
    for (const f of readdirSync(resolve(backend, dir))) {
      if (!f.endsWith('.go') || f.endsWith('_test.go')) continue;
      const src = readFileSync(resolve(backend, dir, f), 'utf8');
      for (const m of src.matchAll(/ValidationError\{(.*)/g)) {
        const text = [...(m[1] ?? '').matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1]).join('');
        if (text) out.add(text.replace(/%d/g, '3').replace(/%s/g, 'title').replace(/^( |\.|:)/, 'title$1'));
      }
    }
  }
  return [...out];
}

describe('errorText', () => {
  it('knows every message of the server', () => {
    const all = serverMessages();
    expect(all.length).toBeGreaterThan(50);
    expect(all.filter((m) => ruleFor(m) === null)).toEqual([]);
  });

  it('names the field in the editor\u2019s language', () => {
    expect(invalid('a field value is not allowed (ashiqs_role_check)')).toBe('«Rol»: bu dəyər qəbul olunmur.');
    expect(invalid('a field value is not allowed (media_assets_license_url_check)')).toBe('«Lisenziya keçidi»: bu dəyər qəbul olunmur.');
    expect(invalid('a field value is not allowed (x_pkey)')).toBe('Bu dəyər qəbul olunmur.');
    expect(invalid('columns[0].title.az: 1–60 characters, no < >')).toBe('«Başlıq (AZ)»: 1–60 simvol, < və > işarələri olmadan.');
    expect(invalid('cannot move from draft to published')).toBe('«Qaralama» mərhələsindən «Dərc olunub» mərhələsinə keçmək olmaz.');
    expect(invalid('no ashiq with id ashiq-1')).toBe('Belə material yoxdur: Aşıq «ashiq-1».');
  });

  it('never shows the server\u2019s English', () => {
    expect(invalid('invalid JSON body')).toBe('Sorğu qəbul olunmadı. Səhifəni yeniləyib yenidən cəhd edin.');
    expect(invalid('something new')).toBe('Məlumat qəbul olunmadı. Sahələri yoxlayın.');
    expect(errorText(new ApiError(409, 'conflict', 'id or slug is already taken'), t)).toBe('Bu id və ya ünvan adı (slug) artıq istifadə olunur.');
    expect(errorText(new ApiError(403, 'forbidden', 'your role does not allow this'), t)).toBe('Rolunuz bu əməliyyata icazə vermir.');
    expect(errorText(new ApiError(403, 'bad_origin', 'x', 'https://portal.example'), t)).toContain('https://portal.example');
    expect(errorText(new ApiError(502, 'unknown', 'Bad Gateway'), t)).toBe('Serverdə xəta baş verdi. Bir az sonra yenidən cəhd edin.');
    expect(errorText(new ApiError(413, 'unknown', 'Payload Too Large'), t)).toBe('Fayl və ya mətn həddən artıq böyükdür.');
    expect(errorText(new TypeError('Failed to fetch'), t)).toBe('Serverlə əlaqə yoxdur. İnterneti yoxlayıb yenidən cəhd edin.');
  });
});
