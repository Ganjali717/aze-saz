import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { brand } from '../../config/brand';
import { azCms } from '../../i18n/azCms';

// The files of «İxrac» are written by the server and say the same words as the
// pages. After a change of azCms.ts: WORDS=1 npx vitest run exportWords
const FILE = '../backend/internal/cms/exportwords.json';
const USED = /^cms\.(wf|src|kind|role|inbox|tr|action|lib|job|jobError|filter|trash|col|users|team|audit|seo|list|nav|export|sample)\b/;

it('the server knows the words of the lists', () => {
  const words = JSON.stringify({ brand: brand.name, ...Object.fromEntries(Object.entries(azCms).filter(([k]) => USED.test(k))) }, null, 1);
  if (process.env.WORDS) writeFileSync(FILE, `${words}\n`);
  expect(readFileSync(FILE, 'utf8').trim()).toBe(words);
});
